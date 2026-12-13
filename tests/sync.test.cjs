const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs/promises')
const os = require('node:os')
const p = require('node:path')
const { Folder, Vault, Dav, snapshot, validate } = require('../app/vault.cjs')
const { Sync } = require('../app/sync.cjs')
const { gameKey } = require('../app/scan.cjs')
async function fixture(t, remote) {
  const tmp = await fs.mkdtemp(p.join(os.tmpdir(), 'kanga-test-'))
  t.after(() => fs.rm(tmp, { recursive: true, force: true }))
  const dir = async (name) => {
    const path = p.join(tmp, name)
    await fs.mkdir(path)
    return path
  }
  const archive = await dir('shared')
  async function device(name) {
    const root = await dir(name)
    const game = { title: 'Test', gid: gameKey('Test'), root, slot: 'Principale' }
    const vault = new Vault(remote ? remote() : new Folder(archive))
    const recovery = new Vault(new Folder(await dir(name + '-backup')))
    const engine = new Sync(vault, name, undefined, recovery)
    await vault.refresh()
    await recovery.refresh()
    const inspect = async () => {
      await vault.refresh()
      return engine.inspect(game)
    }
    const run = async (action = 'sync', value, options = {}) => {
      const view = await inspect()
      return engine.run(game, { action, value, token: view.token, ...options })
    }
    const file = p.join(root, 'slot.sav')
    return {
      game,
      vault,
      recovery,
      engine,
      run,
      inspect,
      read: () => fs.readFile(file, 'utf8'),
      write: (s) => fs.writeFile(file, s),
    }
  }
  const a = await device('A'),
    b = await device('B')
  await a.write('prima')
  const first = await a.run()
  assert.equal(first.status, 'synced')
  assert.equal((await b.inspect()).status, 'download')
  await b.run()
  assert.equal(await b.read(), 'prima')
  return { archive, a, b, first: first.heads[0] }
}
test('Trasferimento su due PC, nessun duplicato, recupero e ripristino', async (t) => {
  const { a, b, first } = await fixture(t)
  await b.run()
  assert.equal(b.vault.list().length, 1)
  await b.write('seconda')
  await b.run()
  assert.equal((await a.inspect()).status, 'download')
  await a.run()
  assert.equal(await a.read(), 'seconda')
  assert.equal(a.recovery.list().length, 1)
  await a.run('restore', first.id)
  await b.run()
  assert.equal(await b.read(), 'prima')
  assert.equal(b.vault.list().length, 3)
})
for (const choose of ['local', 'cloud'])
  test('Divergenza, scelta ' + choose + ' e mantenimento di entrambe le versioni', async (t) => {
    const { a, b } = await fixture(t)
    await a.write('locale')
    await b.write('remoto')
    await b.run()
    const view = await a.run()
    assert.equal(view.status, 'conflict')
    assert.equal(await a.read(), 'locale')
    const r = await a.run('resolve', choose === 'local' ? 'local' : view.heads[0].id)
    assert.equal(r.status, 'synced')
    assert.equal(a.vault.heads(a.game.gid, a.game.slot).length, 1)
    assert.equal(new Set(a.vault.list().map((v) => v.digest)).size, 3)
    await b.run()
    assert.equal(await a.read(), choose === 'local' ? 'locale' : 'remoto')
    assert.equal(await b.read(), await a.read())
  })
test('Pubblicazioni simultanee non si sovrascrivono', async (t) => {
  const { a, b } = await fixture(t)
  await a.write('1')
  await b.write('2')
  await Promise.all([a.inspect(), b.inspect()])
  await Promise.all([a.engine.run(a.game), b.engine.run(b.game)])
  const conflict = await b.inspect()
  assert.equal(conflict.status, 'conflict')
  assert.equal(conflict.heads.length, 2)
  await b.run('resolve', conflict.heads.find((r) => r.device === 'A').id)
  assert.equal(await b.read(), '1')
  assert.equal((await a.run()).status, 'synced')
})
test('Rifiuta scelta scaduta e cartella locale vuota', async (t) => {
  const { a, b } = await fixture(t)
  await a.write('a')
  await b.write('b')
  await b.run()
  const { token } = await a.inspect()
  await a.write('altro')
  await assert.rejects(a.run('resolve', 'local', { token }), /Versioni cambiate/)
  await fs.unlink(p.join(a.game.root, 'slot.sav'))
  assert.equal((await a.run()).status, 'conflict')
  await assert.rejects(a.run('resolve', 'local'), /file/)
})
test('Profili indipendenti e versioni con nome', async (t) => {
  const { a, b } = await fixture(t)
  await a.run('create', 'Partita B')
  await a.write('differente')
  await a.run('checkpoint', 'Prima del boss')
  await a.run('switch', 'Principale')
  assert.equal(await a.read(), 'prima')
  await b.run('switch', 'Partita B')
  assert.equal(await b.read(), 'differente')
  assert.equal(b.vault.heads(b.game.gid, 'Partita B')[0].note, 'Prima del boss')
})
test('Blob danneggiato o gioco in esecuzione non sostituiscono i file', async (t) => {
  const { a, b, archive } = await fixture(t)
  await b.write('nuovo')
  await b.run()
  const remote = b.vault.records.get(b.game.base)
  await fs.writeFile(p.join(archive, remote.files[0].hash + '.gz'), 'errore')
  await assert.rejects(a.run())
  assert.equal(await a.read(), 'prima')
  a.engine.guard = async () => {
    throw Error('gioco aperto')
  }
  await assert.rejects(a.run(), /gioco aperto/)
})
test('Nessuna scrittura fuori dalla cartella o di programmi', async (t) => {
  const { a } = await fixture(t)
  const r = a.vault.list()[0]
  for (const path of ['../test', 'C:/x', '/x', 'a\\..\\x', 'a/CON', 'x.exe', 'a/b.txt:cmd', 'a/b.']) {
    assert.throws(() => validate({ ...r, files: [{ ...r.files[0], path }] }))
  }
  await fs.writeFile(p.join(a.game.root, 'x.exe'), '')
  await assert.rejects(snapshot(a.game.root))
})
test('WebDAV HTTPS con PROPFIND, PUT e GET simulati', async (t) => {
  const data = new Map()
  const server = 'https://cloud.example/dav/Kanga-v1/'
  t.mock.method(global, 'fetch', async (url, { method, headers, body }) => {
    assert.ok(url.startsWith(server))
    assert.ok(headers.Authorization.startsWith('Basic '))
    const name = url.slice(server.length)
    if (method === 'MKCOL') return new Response(null, { status: 405 })
    if (method === 'PROPFIND')
      return new Response(
        '<d:multistatus xmlns:d="DAV:">' +
          ['', ...data.keys()]
            .map((k) => '<d:response><d:href>/dav/Kanga-v1/' + k + '</d:href></d:response>')
            .join('') +
          '</d:multistatus>',
        { status: 207 },
      )
    if (method === 'PUT') {
      assert.equal(headers['If-None-Match'], '*')
      data.set(name, body)
      return new Response(null, { status: 201 })
    }
    assert.equal(method, 'GET')
    return new Response(data.get(name))
  })
  assert.throws(() => new Dav('http://cloud.example', 'test', 'pwd'))
  await fixture(t, () => new Dav('https://cloud.example/dav', 'test', 'pwd'))
  assert.equal(data.size, 2)
})

test('Controllo automatico attende file stabili e rispetta le modifiche locali', async (t) => {
  const { a, b } = await fixture(t)
  const automatic = (device) => device.run('sync', null, { automatic: true })
  await a.write('salvataggio in corso')
  assert.equal((await automatic(a)).status, 'upload')
  assert.equal(a.vault.list().length, 1)
  const past = new Date(Date.now() - 60000)
  for (const device of [a, b]) await fs.utimes(p.join(device.game.root, 'slot.sav'), past, past)
  assert.equal((await automatic(a)).status, 'synced')
  assert.equal((await automatic(b)).status, 'synced')
  assert.equal(await b.read(), 'salvataggio in corso')
  await a.write('partita da PC A')
  await b.write('partita da PC B')
  await a.run()
  assert.equal((await automatic(b)).status, 'conflict')
  assert.equal(await b.read(), 'partita da PC B')
})

test('Un download incompleto non pubblica una decisione sul conflitto', async (t) => {
  const { a, b, archive } = await fixture(t)
  await a.write('locale')
  await b.write('cloud')
  await b.run()
  const remote = b.vault.records.get(b.game.base)
  await fs.unlink(p.join(archive, remote.files[0].hash + '.gz'))
  await assert.rejects(a.run('resolve', remote.id))
  assert.equal(await a.read(), 'locale')
  assert.equal((await a.inspect()).status, 'conflict')
  assert.ok(a.vault.list().every((r) => !r.note.startsWith('Scelta versione')))
})

