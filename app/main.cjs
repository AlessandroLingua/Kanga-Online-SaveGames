const {
  app,
  BrowserWindow,
  dialog,
  ipcMain,
  Menu,
  Tray,
  shell,
  safeStorage,
  Notification,
} = require('electron')
const p = require('node:path')
const fs = require('node:fs/promises')
const os = require('node:os')
const { scan, gameKey, processes } = require('./scan.cjs')
const { Vault, Folder, Dav, realFolder, inside, assert } = require('./vault.cjs')
const { Sync, brief, initial } = require('./sync.cjs')
const { parseClient, links, login } = require('./google-auth.cjs')
const { GoogleDrive } = require('./google-drive.cjs')

// Keep the original profile, including the Windows encryption key, across the rename.
if (!app.commandLine.hasSwitch('user-data-dir')) {
  const profile = p.join(app.getPath('appData'), 'Kanga')
  require('node:fs').mkdirSync(profile, { recursive: true })
  app.setPath('userData', profile)
}
const data = app.getPath('userData'),
  config = p.join(data, 'settings.json'),
  local = p.join(data, 'archivio')
const icon = p.join(__dirname, '../assets/icon.ico')
let settings = { device: os.hostname(), games: {}, extra: [], hidden: [] }
let auth, progress
function protect(obj) {
  assert(safeStorage.isEncryptionAvailable(), 'Protezione delle credenziali di Windows non disponibile.')
  return safeStorage.encryptString(JSON.stringify(obj)).toString('base64')
}
function unlock(secret) {
  try {
    return JSON.parse(safeStorage.decryptString(Buffer.from(secret, 'base64')))
  } catch {
    throw Error('Credenziali non leggibili. Importa il client e accedi di nuovo su questo PC.')
  }
}
let found = [],
  running = [],
  states = new Map(),
  approved = new Set(),
  covers = {},
  vault,
  localVault,
  recovery,
  win,
  tray
let busy = false,
  quitting = false,
  warning = '',
  partial = false,
  lastCheck,
  scanned
const save = async () => {
  await fs.writeFile(config + '.tmp', JSON.stringify(settings, null, 2), { flush: true })
  await fs.rename(config + '.tmp', config)
}
async function setVault(options, initialToken) {
  if (!options) return localVault
  if (options.type === 'google')
    return new Vault(new GoogleDrive(() => unlock(options.secret), options.folder, initialToken))
  if (options.type === 'folder') return new Vault(new Folder(options.path))
  const password = safeStorage.decryptString(Buffer.from(options.secret, 'base64'))
  return new Vault(new Dav(options.url, options.user, password))
}
async function rescan() {
  const result = await scan(app.getPath('documents'), settings.extra)
  found = result.games
  partial = result.partial
  covers = {}
  for (const g of found)
    if (g.cover) {
      const bytes = await fs.readFile(g.cover).catch(() => null)
      if (bytes) covers[g.gid] = 'data:image/jpeg;base64,' + bytes.toString('base64')
    }
  scanned = Date.now()
}
function library() {
  const games = new Map()
  for (const r of vault.list())
    games.set(r.gid, { gid: r.gid, title: r.title, store: 'Archivio', choices: [] })
  for (const g of found) games.set(g.gid, g)
  for (const g of Object.values(settings.games)) {
    const info = games.get(g.gid)
    games.set(g.gid, {
      ...g,
      ...info,
      store: info && info.store !== 'Archivio' ? info.store : g.store,
      choices: info?.choices || [],
    })
  }
  return [...games.values()]
}
function state() {
  const { secret, ...cloud } = settings.cloud || {}
  const history = vault.list().map(brief)
  for (const archive of [recovery, ...(vault === localVault ? [] : [localVault])]) {
    for (const row of archive.list())
      history.push({ ...brief(row), source: archive === recovery ? 'recovery' : 'offline' })
  }
  history.sort((a, b) => b.at - a.at)
  const games = library()
    .filter((g) => !settings.hidden.includes(g.gid))
    .map((g) => {
      const { cover, ...info } = g
      const slots = [...new Set([g.slot || initial, ...vault.list(g.gid).map((r) => r.slot)])]
      return { ...info, slots, slot: g.slot || initial, cover: covers[g.gid], ...states.get(g.gid) }
    })
  return {
    games,
    history,
    device: settings.device,
    paused: settings.paused,
    hidden: settings.hidden.length,
    extra: settings.extra,
    cloud: settings.cloud ? cloud : null,
    project: settings.google?.project,
    progress,
    authorizing: !!auth,
    warning,
    partial,
    lastCheck,
    scanned,
    busy,
    startup: app.getLoginItemSettings({ path: process.execPath, args: ['--hidden'] }).openAtLogin,
  }
}
function send() {
  if (win && !win.isDestroyed()) win.webContents.send('update', state())
}
async function choose(title) {
  const result = await dialog.showOpenDialog(win, {
    title,
    properties: ['openDirectory', 'createDirectory'],
  })
  if (result.canceled) return
  const path = await realFolder(result.filePaths[0])
  approved.add(path)
  return path
}
async function checkFolder(dir, kind, gid) {
  const root = await realFolder(dir)
  for (const protectedDir of [
    os.homedir(),
    app.getPath('documents'),
    app.getPath('desktop'),
    process.env.APPDATA,
    process.env.LOCALAPPDATA,
    p.join(os.homedir(), 'Saved Games'),
    process.env.ProgramFiles,
    process.env['ProgramFiles(x86)'],
    process.env.SystemRoot,
    data,
  ]) {
    assert(
      !inside(root, protectedDir) && !inside(data, root) && !inside(process.env.SystemRoot, root),
      'Scegli una sottocartella dedicata.',
    )
  }
  const other = Object.values(settings.games)
    .filter((g) => g.gid !== gid && g.root)
    .map((g) => g.root)
  if (kind === 'game' && settings.cloud?.type === 'folder') other.push(settings.cloud.path)
  for (const path of other)
    assert(
      !inside(path, root) && !inside(root, path),
      'Le cartelle di giochi e archivio devono essere separate.',
    )
  for (const g of found)
    if (g.install)
      assert(
        !inside(root, g.install),
        'Scegli solo la cartella dei salvataggi, non quella di installazione.',
      )
  return root
}
async function guard(g, beforeSwap) {
  assert((await realFolder(g.root)) === g.root, 'Percorso modificato. Ricollega la cartella.')
  const dir = found.find((item) => item.gid === g.gid)?.install || g.install
  if (beforeSwap && dir) running = await processes()
  if (dir)
    assert(
      !running.some((exe) => inside(dir, exe)),
      'Gioco in esecuzione. Chiudilo prima di sincronizzare.',
    )
}
function engine() {
  const sync = new Sync(vault, settings.device, guard, recovery)
  sync.offline = localVault
  return sync
}
async function refresh() {
  try {
    await vault.refresh()
    warning = ''
    lastCheck = Date.now()
  } catch (err) {
    warning = 'Archivio non raggiungibile. ' + err.message
    throw Error(warning)
  }
}
async function runOne(game, operation) {
  const sync = engine()
  try {
    const view = operation ? await sync.run(game, operation) : await sync.inspect(game)
    const previous = states.get(game.gid)?.status
    states.set(game.gid, view)
    if (
      operation?.automatic &&
      view.status === 'conflict' &&
      previous !== 'conflict' &&
      Notification.isSupported()
    ) {
      const n = new Notification({
        title: 'Kanga Online Savegames · Conflitto',
        body: game.title + ' richiede una scelta.',
        icon,
      })
      n.on('click', show)
      n.show()
    }
  } catch (error) {
    states.set(game.gid, { status: 'error', error: error.message })
    if (operation && !operation.automatic) {
      try {
        states.set(game.gid, await sync.inspect(game))
      } catch {}
      throw error
    }
  }
}
async function checkAll(mode, alreadyRefreshed = false) {
  if (!alreadyRefreshed) await refresh()
  const games = Object.values(settings.games).filter((g) => g.root && !settings.hidden.includes(g.gid))
  if (games.length && mode !== 'inspect') running = await processes()
  for (const g of games) {
    const execute = g.auto && (mode === 'manual' || (mode === 'auto' && !settings.paused))
    if (mode === 'auto' && !execute && states.has(g.gid)) {
      const state = states.get(g.gid)
      const heads = vault.heads(g.gid, g.slot)
      if (
        state.heads?.length === heads.length &&
        heads.every((h) => state.heads.some((s) => s.id === h.id))
      )
        continue
    }
    await runOne(g, execute ? { automatic: true } : null)
  }
  if (games.length) await save()
}
function configureGoogle(text) {
  const client = parseClient(text)
  settings.google = { project: client.project, secret: protect(client) }
}
async function importGoogle() {
  const { canceled, filePaths } = await dialog.showOpenDialog(win, {
    title: 'Importa il client OAuth di Kanga Online Savegames',
    properties: ['openFile'],
    filters: [{ name: 'JSON di Google Cloud', extensions: ['json'] }],
  })
  if (canceled) return
  const file = filePaths[0]
  assert((await fs.stat(file)).size <= 65536, 'Il JSON del client è troppo grande.')
  configureGoogle(await fs.readFile(file, 'utf8'))
}
async function exportGoogle() {
  assert(settings.google, 'Configura prima il client desktop.')
  const { client_id, client_secret, project } = unlock(settings.google.secret)
  const choice = await dialog.showSaveDialog(win, {
    title: 'Salva il client per un altro PC in una posizione privata',
    defaultPath: 'Kanga-Online-Savegames-client.json',
    filters: [{ name: 'Client OAuth desktop', extensions: ['json'] }],
  })
  if (choice.canceled) return
  const parent = await realFolder(p.dirname(choice.filePath))
  const destinations = [data, ...Object.values(settings.games).map((g) => g.root)]
  if (settings.cloud?.type === 'folder') destinations.push(settings.cloud.path)
  assert(
    !destinations.some((root) => root && inside(root, parent)),
    'Scegli una posizione privata fuori dalle cartelle di salvataggio.',
  )
  const installed = {
    project_id: project,
    client_id,
    client_secret,
    auth_uri: 'https://accounts.google.com/o/oauth2/auth',
    token_uri: 'https://oauth2.googleapis.com/token',
    redirect_uris: ['http://localhost'],
  }
  await fs.writeFile(choice.filePath, JSON.stringify({ installed }, null, 2), {
    flag: 'wx',
    mode: 0o600,
    flush: true,
  })
}
async function signIn() {
  assert(settings.google, 'Importa prima il client OAuth di Kanga.')
  const client = unlock(settings.google.secret)
  auth = new AbortController()
  send()
  let token
  try {
    token = await login(client, (url) => shell.openExternal(url), auth.signal)
  } finally {
    auth = null
    show()
    send()
  }
  const cloud = { type: 'google', secret: protect({ client, refresh: token.refresh_token }) }
  const next = await setVault(cloud, token)
  Object.assign(cloud, await next.store.account())
  await next.refresh()
  cloud.folder = next.store.folderId
  const previous = settings.cloud
  const same =
    previous?.type === 'google' && previous.account === cloud.account && previous.folder === cloud.folder
  await activate(cloud, next, same)
}
async function driveBackup() {
  assert(settings.cloud?.type === 'google', 'Collega Google Drive.')
  await refresh()
  running = await processes()
  const games = Object.values(settings.games).filter((g) => g.root && !settings.hidden.includes(g.gid))
  try {
    for (const [i, g] of games.entries()) {
      progress = i + 1 + ' / ' + games.length + ' · ' + g.title
      send()
      // Copy immutable local versions before considering the live folder. Never download here.
      const newProfile = !g.base && !vault.list(g.gid, g.slot).length
      await localVault.copyGame(g.gid, vault)
      const heads = vault.heads(g.gid, g.slot)
      if (newProfile && heads.length === 1) g.base = heads[0].id
      const state = await engine().inspect(g)
      if (['upload', 'synced'].includes(state.status)) {
        await runOne(g, { token: state.token })
        await save()
      } else states.set(g.gid, state)
    }
  } finally {
    progress = null
  }
}
async function connect(options) {
  let cloud
  if (options.type === 'folder') {
    assert(approved.has(options.path), 'Scegli la cartella da collegare.')
    const path =
      p.basename(options.path).toLowerCase() === 'kanga-v1'
        ? options.path
        : p.join(options.path, 'Kanga-v1')
    await fs.mkdir(path, { recursive: true })
    cloud = { type: 'folder', path: await checkFolder(path, 'cloud') }
  } else if (options.type === 'dav') {
    assert(
      options.user && options.password && safeStorage.isEncryptionAvailable(),
      'Inserisci le credenziali e verifica la protezione di Windows.',
    )
    cloud = {
      type: 'dav',
      url: options.url.trim(),
      user: options.user.trim(),
      secret: safeStorage.encryptString(options.password).toString('base64'),
    }
  } else assert(options.type === 'local')
  const next = await setVault(cloud)
  await next.refresh()
  await activate(cloud, next, false)
}
async function activate(cloud, next, same) {
  settings.cloud = cloud
  vault = next
  warning = ''
  lastCheck = Date.now()
  states.clear()
  if (!same)
    for (const g of Object.values(settings.games)) {
      delete g.base
      g.auto = false
    }
  await save()
  await checkAll('inspect', true)
}
async function command(op, a) {
  const game = library().find((g) => g.gid === a.gid)
  const g = settings.games[a.gid]
  switch (op) {
    case 'googleImport':
      await importGoogle()
      break
    case 'googleManual':
      assert(typeof a.json === 'string' && a.json.length <= 65536, 'Dati del client non validi.')
      configureGoogle(a.json)
      break
    case 'googleExport':
      await exportGoogle()
      break
    case 'googleLogin':
      await signIn()
      break
    case 'driveBackup':
      await driveBackup()
      break
    case 'scan':
      await rescan()
      await checkAll('inspect')
      break
    case 'check':
      await checkAll('inspect')
      break
    case 'all':
      await checkAll('manual')
      break
    case 'connect':
      await connect(a)
      break
    case 'prefs':
      if (a.device !== undefined) {
        assert(a.device.trim() && a.device.length <= 50, 'Nome PC non valido.')
        settings.device = a.device.trim()
      }
      if (typeof a.paused === 'boolean') settings.paused = a.paused
      if (typeof a.startup === 'boolean')
        app.setLoginItemSettings({ openAtLogin: a.startup, path: process.execPath, args: ['--hidden'] })
      break
    case 'extra':
      if (a.remove) settings.extra = settings.extra.filter((path) => path !== a.path)
      else {
        assert(approved.has(a.path))
        settings.extra = [...new Set([...settings.extra, a.path])]
      }
      await rescan()
      break
    case 'unhide':
      settings.hidden = []
      break
    case 'hide':
      assert(game)
      settings.hidden.push(game.gid)
      if (g) g.auto = false
      break
    case 'open':
      assert(game && (a.path === game.root || game.choices.includes(a.path) || approved.has(a.path)))
      assert(!(await shell.openPath(await realFolder(a.path))), 'Impossibile aprire la cartella.')
      break
    case 'bind': {
      const title = game?.title || a.title?.trim()
      assert(title && title.length <= 200 && /[\p{L}\d]/u.test(title), 'Inserisci un nome valido.')
      const gid = game?.gid || gameKey(title)
      assert(game || !library().some((g) => g.gid === gid), 'Gioco già presente. Aprilo dalla libreria.')
      assert(approved.has(a.path) || game?.choices.includes(a.path) || game?.root === a.path)
      const root = await checkFolder(a.path, 'game', gid)
      settings.games[gid] = {
        gid,
        title,
        root,
        store: game?.store || 'Manuale',
        install: game?.install,
        slot: g?.slot || initial,
        base: g?.root === root ? g.base : undefined,
        auto: false,
      }
      settings.hidden = settings.hidden.filter((id) => id !== gid)
      await save()
      await runOne(settings.games[gid], null)
      break
    }
    case 'auto':
      assert(
        g?.root && (g.install || !a.on),
        'Per il controllo automatico serve la cartella di installazione.',
      )
      g.auto = !!a.on
      break
    case 'install':
      assert(g?.root && approved.has(a.path))
      g.install = await realFolder(a.path)
      break
    case 'run':
      assert(g?.root, 'Collega prima la cartella locale.')
      await refresh()
      running = await processes()
      await runOne(g, { ...a, automatic: false })
      break
    default:
      throw Error('Operazione sconosciuta.')
  }
  await save()
}
async function task(fn) {
  if (busy) throw Error('È già in corso una sincronizzazione.')
  busy = true
  send()
  try {
    await fn()
  } finally {
    busy = false
    send()
  }
}
function show() {
  if (win.isMinimized()) win.restore()
  win.show()
  win.focus()
}
async function launch() {
  try {
    settings = JSON.parse(await fs.readFile(config, 'utf8'))
  } catch (err) {
    if (err.code !== 'ENOENT') throw err
  }
  const createLocal = async (root) => {
    await fs.mkdir(root, { recursive: true })
    const archive = new Vault(new Folder(root))
    await archive.refresh()
    return archive
  }
  localVault = await createLocal(local)
  recovery = await createLocal(p.join(data, 'recupero'))
  vault = await setVault(settings.cloud)
  ipcMain.handle('kanga', async (event, op, a = {}) => {
    if (event.senderFrame !== win.webContents.mainFrame) return
    try {
      if (op === 'state') return { data: state() }
      if (op === 'googleCancel') {
        auth?.abort()
        return {}
      }
      if (op === 'googleLink') {
        const url =
          a.key === 'drive' && settings.cloud?.type === 'google'
            ? 'https://drive.google.com/drive/folders/' + encodeURIComponent(settings.cloud.folder)
            : Object.hasOwn(links, a.key)
              ? links[a.key]
              : null
        assert(url, 'Link non disponibile.')
        await shell.openExternal(url)
        return {}
      }
      if (op === 'pick') return { path: await choose(a.title) }
      if (op === 'quit') {
        app.quit()
        return {}
      }
      await task(() => command(op, a))
      return { data: state() }
    } catch (err) {
      return { error: err.message, data: state() }
    }
  })
  Menu.setApplicationMenu(null)
  win = new BrowserWindow({
    width: 1310,
    height: 875,
    minWidth: 960,
    minHeight: 685,
    backgroundColor: '#101116',
    icon,
    show: false,
    titleBarStyle: 'hidden',
    titleBarOverlay: { color: '#101116', symbolColor: '#b9becb', height: 38 },
    webPreferences: {
      preload: p.join(__dirname, 'preload.cjs'),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
    },
  })
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  win.webContents.on('will-navigate', (e) => e.preventDefault())
  win.webContents.session.setPermissionRequestHandler((_, __, cb) => cb(false))
  win.on('close', (e) => {
    if (auth) auth.abort()
    if (!quitting && (busy || Object.values(settings.games).some((g) => g.auto))) {
      e.preventDefault()
      win.hide()
    }
  })
  win.on('closed', () => {
    if (!quitting) app.quit()
  })
  tray = new Tray(icon)
  tray.setToolTip('Kanga Online Savegames')
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: 'Apri Kanga Online Savegames', click: show },
      { label: 'Esci', click: () => app.quit() },
    ]),
  )
  tray.on('click', show)
  await win.loadFile(p.join(__dirname, '../dist/index.html'))
  if (!process.argv.includes('--hidden')) show()
  await task(async () => {
    await rescan()
    send()
    await checkAll('auto')
  }).catch((e) => {
    warning = e.message
  })
  send()
  setInterval(() => {
    if (
      busy ||
      settings.paused ||
      (!settings.cloud && !Object.values(settings.games).some((g) => g.auto))
    )
      return
    task(() => checkAll('auto')).catch((err) => {
      warning = err.message
      send()
    })
  }, 60000)
}
if (!app.requestSingleInstanceLock()) app.quit()
else {
  app.on('second-instance', () => {
    if (win) show()
  })
  app.on('before-quit', (e) => {
    if (busy) {
      e.preventDefault()
      dialog.showMessageBox(win, { message: 'Operazione in corso. Attendi il termine prima di uscire.' })
      return
    }
    quitting = true
  })
  app
    .whenReady()
    .then(launch)
    .catch((e) => {
      dialog.showErrorBox('Avvio di Kanga Online Savegames', e.message)
      app.quit()
    })
}
