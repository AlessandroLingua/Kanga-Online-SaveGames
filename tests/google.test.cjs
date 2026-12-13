const test = require('node:test')
const assert = require('node:assert/strict')
const { createHash } = require('node:crypto')
const { parseClient, scope, login } = require('../app/google-auth.cjs')
const { GoogleDrive } = require('../app/google-drive.cjs')
const { Vault, snapshot, Folder } = require('../app/vault.cjs')
const { Sync } = require('../app/sync.cjs')
const { gameKey } = require('../app/scan.cjs')
const fs = require('node:fs/promises')
const p = require('node:path')
const os = require('node:os')
const fake = {
  client_id: '12345-test.apps.googleusercontent.com',
  client_secret: 'fake-client-secret',
  project_id: 'kanga-test',
}
const client = parseClient(JSON.stringify({ installed: { ...fake, token_uri: 'https://example.org' } }))
const credentials = () => ({ client, refresh: 'test-refresh' })
const initial = { access_token: 'test-access', refresh_token: 'test-refresh', expires_in: 3600, scope }
const json = (obj, status = 200) => Response.json(obj, { status })
test('Importazione limitata ai client desktop senza fidarsi degli endpoint del file', () => {
  assert.equal(client.token_uri, undefined)
  assert.equal(client.project, 'kanga-test')
  for (const wrong of [
    '{}',
    'null',
    '',
    JSON.stringify({ web: fake }),
    JSON.stringify({ installed: { ...fake, client_id: 'wrong' } }),
  ])
    assert.throws(() => parseClient(wrong))
})
test('OAuth tramite loopback reale, state, PKCE e permesso drive.file', async (t) => {
  const request = global.fetch
  let challenge, redirect
  t.mock.method(global, 'fetch', async (url, { body }) => {
    assert.equal(url, 'https://oauth2.googleapis.com/token')
    assert.equal(body.get('code'), 'test-code')
    assert.equal(body.get('redirect_uri'), redirect)
    assert.equal(body.get('grant_type'), 'authorization_code')
    assert.equal(createHash('sha256').update(body.get('code_verifier')).digest('base64url'), challenge)
    return json(initial)
  })
  const auth = await login(
    client,
    async (url) => {
      const u = new URL(url)
      assert.equal(u.origin, 'https://accounts.google.com')
      const q = u.searchParams
      assert.equal(q.get('scope'), scope)
      assert.equal(q.get('access_type'), 'offline')
      assert.equal(q.get('code_challenge_method'), 'S256')
      assert.ok(!url.includes(fake.client_secret))
      redirect = q.get('redirect_uri')
      assert.equal(new URL(redirect).hostname, '127.0.0.1')
      challenge = q.get('code_challenge')
      assert.equal((await request(redirect + '?code=x&state=no')).status, 400)
      const result = await request(redirect + '?code=test-code&state=' + q.get('state'))
      assert.equal(result.status, 200)
      assert.ok(!(await result.text()).includes('test-code'))
    },
    AbortSignal.timeout(6000),
  )
  assert.equal(auth.refresh_token, initial.refresh_token)
})
test('Login annullato e accesso rifiutato si interrompono senza scambiare il codice', async () => {
  const cancel = new AbortController()
  await assert.rejects(
    login(client, () => cancel.abort(), cancel.signal),
    /annullato/,
  )
  await assert.rejects(
    login(
      client,
      async (url) => {
        const q = new URL(url).searchParams
        await fetch(q.get('redirect_uri') + '?error=access_denied&state=' + q.get('state'))
      },
      AbortSignal.timeout(6000),
    ),
    /non autorizzato/,
  )
})
test('Scadenza, rinnovo della sessione e gestione della revoca', async (t) => {
  let count = 0
  const drive = new GoogleDrive(credentials, null, initial)
  t.mock.method(global, 'fetch', async (url, { headers, body }) => {
    count++
    if (count === 1) return json({}, 401)
    if (count === 2) {
      assert.equal(body.get('grant_type'), 'refresh_token')
      assert.equal(body.get('refresh_token'), 'test-refresh')
      return json({ ...initial, access_token: 'renewed' })
    }
    assert.equal(headers.Authorization, 'Bearer renewed')
    return json({ user: { permissionId: 'ID', emailAddress: 'test@example.com' } })
  })
  assert.deepEqual(await drive.account(), { email: 'test@example.com', account: 'ID' })
  assert.equal(count, 3)
  t.mock.method(global, 'fetch', async () => json({ error: 'invalid_grant' }, 400))
  await assert.rejects(new GoogleDrive(credentials).open(), /revocata/)
})
test('Archivio Drive simulato tra PC, caricamento della cronologia e deduplica', async (t) => {
  const tmp = await fs.mkdtemp(p.join(os.tmpdir(), 'kanga-drive-'))
  t.after(() => fs.rm(tmp, { recursive: true, force: true }))
  const files = new Map()
  let folder
  let nextPage = false
  t.mock.method(global, 'fetch', async (url, { headers, body, method }) => {
    const u = new URL(url),
      q = u.searchParams
    assert.equal(u.origin, 'https://www.googleapis.com')
    assert.equal(headers.Authorization, 'Bearer test-access')
    if (q.get('alt') === 'media') return new Response(files.get(u.pathname.split('/').pop()).data)
    if (q.get('uploadType') === 'multipart') {
      const boundary = headers['Content-Type'].split('boundary=')[1]
      const first = body.indexOf('\r\n\r\n') + 4
      const metadata = JSON.parse(body.subarray(first, body.indexOf('\r\n--', first)).toString())
      assert.deepEqual(metadata.parents, [folder.id])
      assert.equal(metadata.appProperties.kangaVault, 'v1')
      const data = body.subarray(
        body.indexOf('\r\n\r\n', first) + 4,
        body.indexOf('\r\n--' + boundary + '--'),
      )
      const id = 'id' + files.size
      files.set(id, { name: metadata.name, id, data, size: String(data.length) })
      return json({ id, size: String(data.length) })
    }
    if (method === 'POST') {
      assert.equal(JSON.parse(body).name, 'Kanga Online Savegames')
      folder = { id: 'folder' }
      return json(folder)
    }
    assert.ok(q.get('q').includes('appProperties'))
    if (q.get('q').includes('mimeType')) return json({ files: folder ? [folder] : [] })
    const rows = [...files.values()].map(({ data, ...meta }) => meta)
    if (q.get('pageToken')) {
      nextPage = true
      return json({ files: rows.slice(1) })
    }
    return json({ files: rows.slice(0, 1), nextPageToken: rows.length > 1 ? 'page2' : undefined })
  })
  const game = {
    gid: gameKey('Adventure'),
    title: 'Adventure',
    slot: 'Principale',
    root: p.join(tmp, 'PC1'),
  }
  const target = { ...game, root: p.join(tmp, 'PC2') }
  await fs.mkdir(game.root)
  await fs.mkdir(target.root)
  const local = new Vault(new Folder(tmp))
  const a = new Vault(new GoogleDrive(credentials, null, initial))
  await a.refresh()
  await local.refresh()
  await fs.writeFile(p.join(game.root, 'save.sav'), 'esempio')
  const snap = await snapshot(game.root)
  await local.publish(game, game.slot, snap, 'desktop', 'Copia', [], game.root)
  await local.publish(game, 'secondo', snap, 'desktop', 'Secondo', [], game.root)
  await local.copyGame(game.gid, a)
  await local.copyGame(game.gid, a)
  assert.equal(files.size, 3)
  const b = new Vault(new GoogleDrive(credentials, null, initial))
  await b.refresh()
  assert.ok(nextPage)
  assert.equal(b.list().length, 2)
  await new Sync(b, 'portatile').run(target)
  assert.equal(await fs.readFile(p.join(target.root, 'save.sav'), 'utf8'), 'esempio')
  folder.shared = true
  await assert.rejects(b.refresh(), /condivisa/)
})
test('File grandi a blocchi tramite sessione Drive e isolamento degli URL', async (t) => {
  const drive = new GoogleDrive(credentials, 'folder', initial)
  drive.names = new Set()
  drive.index = new Map()
  const data = Buffer.alloc(10 * 1024 * 1024)
  const name = 'b'.repeat(64) + '.gz'
  let received = 0
  t.mock.method(global, 'fetch', async (url, { method, headers, body }) => {
    if (method === 'POST')
      return new Response(null, {
        headers: { location: 'https://www.googleapis.com/upload/drive/v3/files?upload_id=test' },
      })
    assert.equal(method, 'PUT')
    assert.equal(
      headers['Content-Range'],
      'bytes ' + received + '-' + (received + body.length - 1) + '/' + data.length,
    )
    received += body.length
    if (received < data.length)
      return new Response(null, { status: 308, headers: { Range: 'bytes=0-' + (received - 1) } })
    return json({ id: 'big', size: String(received) })
  })
  await drive.put(name, data)
  assert.equal(received, data.length)
  assert.ok(drive.names.has(name))
  await assert.rejects(drive.request('https://example.com/upload/drive/v3/files'), /non valido/)
})
