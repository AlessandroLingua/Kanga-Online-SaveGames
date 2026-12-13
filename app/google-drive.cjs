const { randomUUID } = require('node:crypto')
const { token, retry } = require('./google-auth.cjs')
const { assert } = require('./vault.cjs')
const api = 'https://www.googleapis.com/drive/v3'
const upload = 'https://www.googleapis.com/upload/drive/v3/files'
const folderType = 'application/vnd.google-apps.folder'
const kind = 'application/octet-stream'
const mark = { kangaVault: 'v1' }
const validId = (id) => typeof id === 'string' && /^[a-z0-9_-]+$/i.test(id)
async function failure(response) {
  const { error } = await response.json().catch(() => ({}))
  const reason = error?.errors?.[0]?.reason
  if (response.status === 401) throw Error(retry)
  if (reason === 'storageQuotaExceeded')
    throw Error('Spazio su Google Drive esaurito. Libera spazio e riprova.')
  if (reason === 'accessNotConfigured' || error?.details?.some((d) => d.reason === 'SERVICE_DISABLED'))
    throw Error(
      'Abilita Google Drive API nello stesso progetto del client e riprova tra qualche minuto.',
    )
  if (response.status === 403)
    throw Error(
      'Accesso negato. Verifica che Google Drive API sia attiva e che il tuo account sia autorizzato.',
    )
  if (response.status === 429 || response.status >= 500)
    throw Error('Google Drive temporaneamente occupato. Riprova tra poco.')
  throw Error(
    'Google Drive · richiesta non riuscita (' + response.status + '). Riprova o ricollega l’account.',
  )
}
class GoogleDrive {
  constructor(getCredentials, folderId, initial) {
    this.getCredentials = getCredentials
    this.folderId = folderId
    if (initial) this.setToken(initial)
  }
  setToken(json) {
    this.access = json.access_token
    this.until = Date.now() + (Number(json.expires_in || 3600) - 60) * 1000
  }
  async request(url, options = {}, resume = false) {
    const target = new URL(url)
    assert(
      target.origin === 'https://www.googleapis.com' &&
        !target.username &&
        !target.password &&
        (target.pathname.startsWith('/drive/v3/') || target.pathname === '/upload/drive/v3/files'),
      'Indirizzo Drive non valido.',
    )
    for (let i = 0; i < 2; i++) {
      if (!this.access || Date.now() >= this.until) {
        const { client, refresh } = this.getCredentials()
        this.setToken(await token(client, { grant_type: 'refresh_token', refresh_token: refresh }))
      }
      const response = await fetch(url, {
        ...options,
        headers: { ...options.headers, Authorization: 'Bearer ' + this.access },
        redirect: 'manual',
        signal: AbortSignal.timeout(120000),
        cache: 'no-store',
      })
      if (response.ok || (resume && response.status === 308)) return response
      if (response.status !== 401 || i === 1) await failure(response)
      await response.body?.cancel()
      this.access = null
    }
  }
  async account() {
    const res = await this.request(api + '/about?fields=user(emailAddress,permissionId,displayName)')
    const { user } = await res.json()
    assert(user?.permissionId, 'Impossibile identificare l’account Google Drive.')
    return { account: user.permissionId, email: user.emailAddress || user.displayName || 'Google Drive' }
  }
  async list(query) {
    const files = []
    const params = new URLSearchParams({
      spaces: 'drive',
      pageSize: '1000',
      fields: 'nextPageToken,incompleteSearch,files(id,name,size,shared)',
      q:
        "trashed = false and 'me' in owners and appProperties has { key='kangaVault' and value='v1' } and " +
        query,
    })
    const seen = new Set()
    while (true) {
      const response = await this.request(api + '/files?' + params)
      const page = await response.json()
      assert(
        Array.isArray(page.files) &&
          !page.incompleteSearch &&
          page.files.every((item) => validId(item.id)),
        'Elenco Drive incompleto. Riprova.',
      )
      files.push(...page.files)
      if (!page.nextPageToken) return files
      assert(!seen.has(page.nextPageToken))
      seen.add(page.nextPageToken)
      params.set('pageToken', page.nextPageToken)
    }
  }
  async open() {
    // Concurrent first sign-ins can produce two folders. Read both, then converge on one.
    const folders = await this.list("mimeType = '" + folderType + "'")
    assert(
      !folders.some((f) => f.shared),
      'La cartella di Kanga è condivisa. Rendila privata su Google Drive prima di continuare.',
    )
    if (this.folderId)
      assert(
        folders.some((f) => f.id === this.folderId),
        'Cartella Kanga assente su Drive. Controlla il cestino o ricollega l’account.',
      )
    if (!folders.length) {
      const res = await this.request(api + '/files?fields=id', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: 'Kanga Online Savegames',
          mimeType: folderType,
          appProperties: mark,
        }),
      })
      const folder = await res.json()
      assert(validId(folder.id))
      folders.push(folder)
    }
    this.folderId = folders.map((f) => f.id).sort()[0]
    const files = await this.list(
      '(' + folders.map((f) => "'" + f.id + "' in parents").join(' or ') + ')',
    )
    this.index = new Map()
    for (const file of files) {
      if (/^[a-f0-9]{64}\.(json|gz)$/.test(file.name)) this.index.set(file.name, file)
    }
    this.names = new Set(this.index.keys())
  }
  async get(name, max) {
    const file = this.index.get(name)
    assert(file && Number(file.size) <= max, 'File di Drive mancante o troppo grande.')
    const res = await this.request(api + '/files/' + file.id + '?alt=media')
    const chunks = []
    let size = 0
    for await (const part of res.body) {
      size += part.length
      assert(size <= max, 'Download Drive troppo grande.')
      chunks.push(part)
    }
    assert(size === Number(file.size), 'Download Drive incompleto. Riprova.')
    return Buffer.concat(chunks)
  }
  async put(name, data) {
    assert(/^[a-f0-9]{64}\.(json|gz)$/.test(name) && validId(this.folderId))
    if (this.names.has(name)) return
    const metadata = JSON.stringify({
      name,
      parents: [this.folderId],
      mimeType: kind,
      appProperties: mark,
    })
    let res
    if (data.length <= 4 * 1024 * 1024) {
      const boundary = 'kanga-' + randomUUID()
      const head =
        '--' +
        boundary +
        '\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n' +
        metadata +
        '\r\n--' +
        boundary +
        '\r\nContent-Type: ' +
        kind +
        '\r\n\r\n'
      const body = Buffer.concat([Buffer.from(head), data, Buffer.from('\r\n--' + boundary + '--\r\n')])
      res = await this.request(upload + '?uploadType=multipart&fields=id,size', {
        method: 'POST',
        headers: { 'Content-Type': 'multipart/related; boundary=' + boundary },
        body,
      })
    } else {
      const init = await this.request(upload + '?uploadType=resumable&fields=id,size', {
        method: 'POST',
        body: metadata,
        headers: {
          'Content-Type': 'application/json',
          'X-Upload-Content-Type': kind,
          'X-Upload-Content-Length': String(data.length),
        },
      })
      const url = init.headers.get('location')
      assert(url, 'Sessione di caricamento mancante.')
      let offset = 0
      do {
        const end = Math.min(data.length, offset + 8 * 1024 * 1024)
        res = await this.request(
          url,
          {
            method: 'PUT',
            body: data.subarray(offset, end),
            headers: {
              'Content-Type': kind,
              'Content-Range': 'bytes ' + offset + '-' + (end - 1) + '/' + data.length,
            },
          },
          true,
        )
        if (res.status !== 308) break
        const received = Number(/^bytes=0-(\d+)$/i.exec(res.headers.get('range'))?.[1]) + 1
        assert(
          received > offset && received <= end && received < data.length,
          'Caricamento Drive interrotto. Riprova.',
        )
        offset = received
      } while (offset < data.length)
    }
    const file = await res.json()
    assert(validId(file.id) && Number(file.size) === data.length, 'Caricamento su Drive incompleto.')
    this.index.set(name, file)
    this.names.add(name)
  }
}
module.exports = { GoogleDrive }
