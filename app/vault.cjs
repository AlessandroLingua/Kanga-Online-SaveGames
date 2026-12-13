const fs = require('node:fs/promises')
const p = require('node:path')
const { createHash, randomUUID } = require('node:crypto')
const { promisify } = require('node:util')
const zlib = require('node:zlib')
const gzip = promisify(zlib.gzip),
  gunzip = promisify(zlib.gunzip)
const { XMLParser } = require('fast-xml-parser')
const hash = (data) => createHash('sha256').update(data).digest('hex')
const hex = /^[a-f0-9]{64}$/
const limit = 512 * 1024 * 1024
const changed = 'I file sono cambiati durante la lettura. Riprova a gioco chiuso.'
const assert = (ok, msg = 'Archivio danneggiato o incompatibile.') => {
  if (!ok) throw Error(msg)
}
function verifyPath(path) {
  assert(
    typeof path === 'string' &&
      path.length <= 1024 &&
      path
        .split('/')
        .every(
          (part) =>
            part && !/[. ]$|[\\<>:"|?*\x00-\x1f]|^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(part),
        ) &&
      !/\.(exe|com|bat|cmd|ps1|scr|lnk|url|vbs|vbe|js|jse|wsf|dll|msi|hta|reg|sys|cpl|pif|jar|msp|scf|wsh)$/i.test(
        path,
      ),
    'Percorso o file non sicuro. Seleziona solo la cartella dei salvataggi.',
  )
}
function inside(parent, child) {
  const relative = p.relative(parent, child)
  return (
    !relative || (relative !== '..' && !relative.startsWith('..' + p.sep) && !p.isAbsolute(relative))
  )
}
async function realFolder(path) {
  const stat = await fs.lstat(path)
  assert(
    stat.isDirectory() && !stat.isSymbolicLink(),
    'La cartella non è disponibile o è un collegamento.',
  )
  return fs.realpath(path)
}
function summary(files) {
  let total = 0,
    mtime = 0
  for (const f of files) {
    total += f.size
    mtime = Math.max(mtime, f.time)
  }
  return {
    total,
    mtime,
    count: files.length,
    digest: hash(JSON.stringify(files.map((f) => [f.path, f.hash]))),
  }
}
async function snapshot(root) {
  await realFolder(root)
  let files = []
  async function walk(sub) {
    for (const entry of await fs.readdir(p.join(root, sub), { withFileTypes: true })) {
      const path = sub ? sub + '/' + entry.name : entry.name
      verifyPath(path)
      assert(!entry.isSymbolicLink(), 'Collegamento nella cartella. Scegli una sottocartella dedicata.')
      if (entry.isDirectory()) {
        await walk(path)
        continue
      }
      assert(entry.isFile(), 'File speciale non supportato.')
      const file = p.join(root, path),
        s = await fs.stat(file)
      assert(
        s.size <= limit && files.length < 20000,
        'Cartella troppo grande. Scegli solo i salvataggi (max 512 MB per file e 20.000 file).',
      )
      const data = await fs.readFile(file)
      assert(data.length === s.size && (await fs.stat(file)).mtimeMs === s.mtimeMs, changed)
      files.push({ path, hash: hash(data), size: s.size, time: Math.floor(s.mtimeMs) })
    }
  }
  await walk('')
  files.sort((a, b) => (a.path < b.path ? -1 : 1))
  return { ...summary(files), files }
}
class Folder {
  constructor(root) {
    this.root = root
  }
  async open() {
    assert(p.relative(await realFolder(this.root), this.root) === '', 'Percorso archivio modificato.')
    this.names = new Set(await fs.readdir(this.root))
  }
  async get(name, max) {
    const file = p.join(this.root, name),
      s = await fs.lstat(file)
    assert(s.isFile() && s.size <= max)
    return fs.readFile(file)
  }
  async put(name, data) {
    const tmp = p.join(this.root, randomUUID() + '.tmp')
    try {
      await fs.writeFile(tmp, data, { flag: 'wx', flush: true })
      await fs.rename(tmp, p.join(this.root, name))
    } finally {
      await fs.unlink(tmp).catch(() => {})
    }
    this.names.add(name)
  }
}
class Dav {
  constructor(url, user, password) {
    const base = new URL(url)
    assert(
      base.protocol === 'https:' && !base.username && !base.password && !base.search && !base.hash,
      'Indica un indirizzo WebDAV HTTPS senza credenziali o parametri.',
    )
    this.url = base.href.replace(/\/+$/, '') + '/Kanga-v1/'
    this.auth = 'Basic ' + Buffer.from(user + ':' + password).toString('base64')
  }
  async request(method, name = '', body, headers = {}, max = 8 * 1024 * 1024) {
    const res = await fetch(this.url + name, {
      method,
      headers: { Authorization: this.auth, ...headers },
      body,
      signal: AbortSignal.timeout(120000),
      redirect: 'error',
      cache: 'no-store',
    })
    if ((method === 'MKCOL' && res.status === 405) || (method === 'PUT' && res.status === 412)) {
      await res.body?.cancel()
      return
    }
    assert(res.ok, 'WebDAV ' + res.status + ' · Controlla URL, accesso e spazio disponibile.')
    const chunks = []
    for await (const part of res.body || []) {
      max -= part.length
      assert(max >= 0, 'Risposta WebDAV troppo grande.')
      chunks.push(part)
    }
    return Buffer.concat(chunks)
  }
  async open() {
    await this.request('MKCOL')
    const xml = await this.request('PROPFIND', '', undefined, { Depth: '1' })
    const parser = new XMLParser({
      removeNSPrefix: true,
      processEntities: false,
      isArray: (tag) => tag === 'response',
    })
    const rows = parser.parse(xml).multistatus?.response
    assert(Array.isArray(rows), 'Il server non ha restituito un elenco WebDAV valido.')
    this.names = new Set(rows.map((r) => String(r.href).split('/').pop()))
  }
  async get(name, max) {
    return this.request('GET', name, undefined, {}, max)
  }
  async put(name, data) {
    await this.request('PUT', name, data, {
      'If-None-Match': '*',
      'Content-Type': 'application/octet-stream',
    })
    this.names.add(name)
  }
}
function validate(c) {
  assert(
    c.v === 1 &&
      /^[a-f0-9]{24}$/.test(c.gid) &&
      Array.isArray(c.parents) &&
      c.parents.every((id) => hex.test(id)) &&
      [c.title, c.device, c.slot, c.note].every(
        (s) => typeof s === 'string' && s.length > 0 && s.length <= 300,
      ) &&
      Number.isSafeInteger(c.at) &&
      c.at > 0 &&
      c.at < 8640000000000000 &&
      Array.isArray(c.files) &&
      c.files.length > 0 &&
      c.files.length <= 20000,
  )
  const seen = new Set()
  for (const f of c.files) {
    verifyPath(f.path)
    assert(
      !seen.has(f.path.toLowerCase()) &&
        hex.test(f.hash) &&
        Number.isSafeInteger(f.size) &&
        f.size >= 0 &&
        f.size <= limit &&
        Number.isSafeInteger(f.time) &&
        f.time >= 0 &&
        f.time < 8640000000000000,
    )
    seen.add(f.path.toLowerCase())
  }
  return summary(c.files)
}
class Vault {
  constructor(store) {
    this.store = store
    this.records = new Map()
  }
  async refresh() {
    await this.store.open()
    const ids = [...this.store.names]
      .filter((s) => /^[a-f0-9]{64}\.json$/.test(s))
      .map((s) => s.slice(0, 64))
    const next = new Map()
    for (const id of ids) {
      let row = this.records.get(id)
      if (!row) {
        const buf = await this.store.get(id + '.json', 16 * 1024 * 1024)
        assert(hash(buf) === id)
        const c = JSON.parse(buf)
        row = { ...c, ...validate(c), id }
      }
      next.set(id, row)
    }
    this.records = next
  }
  list(gid, slot) {
    return [...this.records.values()]
      .filter((r) => (!gid || r.gid === gid) && (!slot || r.slot === slot))
      .sort((a, b) => b.at - a.at)
  }
  async copyGame(gid, destination) {
    // Keep source IDs and parents so a repeated transfer has no side effects.
    const pending = new Map(
      this.list(gid)
        .filter((row) => !destination.records.has(row.id))
        .map((row) => [row.id, row]),
    )
    while (pending.size) {
      const row = [...pending.values()].find((r) => r.parents.every((id) => !pending.has(id)))
      assert(row)
      for (const f of row.files) {
        const name = f.hash + '.gz'
        if (destination.store.names.has(name)) continue
        const compressed = await this.store.get(name, f.size + 1048576)
        const data = await gunzip(compressed, { maxOutputLength: Math.max(1, f.size) })
        assert(
          data.length === f.size && hash(data) === f.hash,
          'Versione locale danneggiata. Trasferimento interrotto.',
        )
        await destination.store.put(name, compressed)
      }
      const name = row.id + '.json'
      const original = await this.store.get(name, 16 * 1024 * 1024)
      assert(hash(original) === row.id)
      await destination.store.put(name, original)
      destination.records.set(row.id, row)
      pending.delete(row.id)
    }
  }
  heads(gid, slot) {
    const rows = this.list(gid, slot)
    const parents = new Set(rows.flatMap((r) => r.parents))
    return rows.filter((r) => !parents.has(r.id))
  }
  descendant(row, id) {
    const seen = new Set(),
      queue = [row]
    while (queue.length) {
      const r = queue.pop()
      if (r.id === id) return true
      if (seen.has(r.id)) continue
      seen.add(r.id)
      for (const parent of r.parents) {
        const prev = this.records.get(parent)
        if (prev && prev.gid === row.gid && prev.slot === row.slot) queue.push(prev)
      }
    }
    return false
  }
  async publish(game, slot, snap, device, note, parents, root) {
    assert(snap.count, 'Non ci sono ancora file da salvare.')
    const c = {
      v: 1,
      gid: game.gid,
      title: game.title,
      slot,
      device,
      note,
      at: Date.now(),
      nonce: randomUUID(),
      parents,
      files: snap.files,
    }
    const info = validate(c)
    for (const f of snap.files) {
      const name = f.hash + '.gz'
      if (this.store.names.has(name)) continue
      assert(root, 'File cloud non ancora disponibile. Attendi la sincronizzazione e riprova.')
      const data = await fs.readFile(p.join(root, f.path))
      assert(hash(data) === f.hash, changed)
      await this.store.put(name, await gzip(data, { level: 3 }))
    }
    if (root) assert((await snapshot(root)).digest === snap.digest, changed)
    const data = Buffer.from(JSON.stringify(c)),
      id = hash(data)
    assert(data.length <= 16 * 1024 * 1024, 'Troppi file nel salvataggio.')
    await this.store.put(id + '.json', data)
    const row = { ...c, ...info, id }
    this.records.set(id, row)
    return row
  }
  async restore(root, row, expected, check) {
    validate(row)
    await realFolder(root)
    const stage = await fs.mkdtemp(p.join(p.dirname(root), '.kanga-'))
    const next = p.join(stage, 'next'),
      backup = p.join(stage, 'original')
    let keep = false
    try {
      for (const f of row.files) {
        const name = f.hash + '.gz'
        assert(
          this.store.names.has(name),
          'File cloud in arrivo. Attendi la sincronizzazione e riprova.',
        )
        const data = await gunzip(await this.store.get(name, limit + 1048576), {
          maxOutputLength: Math.max(1, f.size),
        })
        assert(
          data.length === f.size && hash(data) === f.hash,
          'Verifica del salvataggio fallita. Nessun file sostituito.',
        )
        const dest = p.join(next, f.path)
        await fs.mkdir(p.dirname(dest), { recursive: true })
        await fs.writeFile(dest, data, { flag: 'wx', flush: true })
        await fs.utimes(dest, new Date(), new Date(f.time))
      }
      assert((await snapshot(next)).digest === row.digest, 'Verifica della copia fallita.')
      await check()
      assert((await snapshot(root)).digest === expected.digest, changed)
      await fs.rename(root, backup)
      keep = true
      try {
        assert((await snapshot(backup)).digest === expected.digest, changed)
        await fs.rename(next, root)
      } catch (err) {
        try {
          await fs.rename(backup, root)
        } catch {
          throw Error('Ripristino interrotto. Copia originale in ' + backup)
        }
        keep = false
        throw err
      }
      keep = false
    } finally {
      if (!keep) await fs.rm(stage, { recursive: true, force: true }).catch(() => {})
    }
  }
}
module.exports = { hash, inside, realFolder, assert, Folder, Dav, Vault, snapshot, validate }
