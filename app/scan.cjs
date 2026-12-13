const fs = require('node:fs/promises')
const p = require('node:path')
const os = require('node:os')
const { gunzipSync } = require('node:zlib')
const { promisify } = require('node:util')
const execFile = promisify(require('node:child_process').execFile)
const { createHash } = require('node:crypto')
const env = process.env
const home = os.homedir()
const norm = (s) =>
  s
    .replace(/[™®]/g, '')
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[^a-z0-9\p{L}]/gu, '')
const gameKey = (name) => createHash('sha256').update(norm(name)).digest('hex').slice(0, 24)
const dirs = async (dir) =>
  (await fs.readdir(dir, { withFileTypes: true }).catch(() => []))
    .filter((d) => d.isDirectory() && !d.isSymbolicLink())
    .map((d) => d.name)
const exists = async (dir) => !!dir && (await fs.stat(dir).catch(() => null))?.isDirectory()
const read = (file) => fs.readFile(file, 'utf8').catch(() => '')
async function ps(script) {
  const { stdout } = await execFile(
    'powershell.exe',
    [
      '-NoProfile',
      '-NonInteractive',
      '-Command',
      "[Console]::OutputEncoding=[Text.Encoding]::UTF8; $ErrorActionPreference='SilentlyContinue'; " +
        script,
    ],
    { windowsHide: true, timeout: 25000, maxBuffer: 8 * 1024 * 1024 },
  )
  return JSON.parse(stdout.replace(/^\uFEFF/, ''))
}
async function processes() {
  return ps('ConvertTo-Json -Compress -InputObject @((Get-Process).Path | Where-Object { $_ })')
}
async function registry() {
  return ps(String.raw`
    $items = Get-ItemProperty 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\*','HKLM:\SOFTWARE\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall\*','HKCU:\SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\*' | Where-Object DisplayName | Select-Object DisplayName,InstallLocation,Publisher,PSChildName
    $gog = Get-ItemProperty 'HKLM:\SOFTWARE\WOW6432Node\GOG.com\Games\*','HKLM:\SOFTWARE\GOG.com\Games\*' | Select-Object gameName,path
    @{items=@($items); gog=@($gog); steam=(Get-ItemProperty 'HKCU:\Software\Valve\Steam').SteamPath; drives=@((Get-PSDrive -PSProvider FileSystem).Root)} | ConvertTo-Json -Depth 4 -Compress
  `)
}
let catalog
async function index() {
  if (catalog) return catalog
  const titles = new Map(),
    ids = new Map(),
    folders = new Map()
  const rows = JSON.parse(gunzipSync(await fs.readFile(p.join(__dirname, '../data/catalog.json.gz'))))
  for (const [title, id, foldersList, saves] of rows) {
    const game = { title, id, saves }
    titles.set(norm(title), game)
    if (id) ids.set(id, game)
    for (const folder of foldersList) if (norm(folder).length > 4) folders.set(norm(folder), game)
  }
  return (catalog = { titles, ids, folders })
}
async function candidates(game, docs, steam) {
  const roots = {
    home,
    winDocuments: docs,
    winAppData: env.APPDATA,
    winLocalAppData: env.LOCALAPPDATA,
    winLocalAppDataLow: p.join(home, 'AppData', 'LocalLow'),
    winPublic: env.PUBLIC,
    winProgramData: env.ProgramData,
    base: game.install,
  }
  const out = new Set()
  async function expand(dir, parts) {
    if (!dir || !parts.length || parts.includes('..') || out.size >= 15) return
    const [part, ...rest] = parts
    if (/[<>:*?]/.test(part)) {
      if (!rest.length) {
        // A filename pattern only suggests its parent when it is specific to the game.
        if (!Object.values(roots).includes(dir) && (await exists(dir))) out.add(dir)
      } else if (!part.includes('**')) {
        const re = new RegExp(
          '^' +
            part
              .replace(/[.+^$(){}|[\]\\]/g, '\\$&')
              .replace(/\*/g, '.*')
              .replace(/\?/g, '.') +
            '$',
          'i',
        )
        for (const d of (await dirs(dir)).filter((n) => re.test(n)).slice(0, 24))
          await expand(p.join(dir, d), rest)
      }
      return
    }
    const sub = p.join(dir, part)
    if (rest.length) return expand(sub, rest)
    const stat = await fs.lstat(sub).catch(() => null)
    if (stat?.isDirectory()) out.add(sub)
    else if (stat?.isFile() && !Object.values(roots).includes(dir)) out.add(dir)
  }
  for (const raw of game.paths || []) {
    const [root, ...parts] = raw
      .replaceAll('<storeUserId>', '*')
      .replaceAll('<osUserName>', os.userInfo().username)
      .replaceAll('<storeGameId>', String(game.steamId))
      .split('/')
    if (/^<\w+>$/.test(root)) await expand(roots[root.slice(1, -1)], parts)
  }
  if (game.steamId && steam)
    for (const user of await dirs(p.join(steam, 'userdata'))) {
      const remote = p.join(steam, 'userdata', user, String(game.steamId), 'remote')
      if (await exists(remote)) out.add(remote)
    }
  const clean = game.title.replace(/[<>:"/\\|?*]/g, '')
  for (const guess of [
    p.join(home, 'Saved Games', clean),
    p.join(docs, 'My Games', clean),
    p.join(env.LOCALAPPDATA, clean, 'Saved', 'SaveGames'),
    ...(game.install
      ? ['Saves', 'SaveGames', 'SaveData', 'Saved/SaveGames'].map((d) => p.join(game.install, d))
      : []),
  ]) {
    if (await exists(guess)) out.add(guess)
  }
  return [...out].filter((dir) => !Object.values(roots).includes(dir))
}
async function cover(steam, id) {
  if (!steam || !id) return
  const cache = p.join(steam, 'appcache', 'librarycache'),
    root = p.join(cache, String(id))
  const folders = (await dirs(root)).map((d) => p.join(root, d))
  for (const file of [
    ...folders.map((d) => p.join(d, 'library_header.jpg')),
    p.join(root, 'header.jpg'),
    p.join(cache, id + '_header.jpg'),
    ...folders.map((d) => p.join(d, 'library_hero.jpg')),
  ]) {
    const stat = await fs.stat(file).catch(() => null)
    if (stat?.size && stat.size < 1600000) return file
  }
}
async function scan(docs, extra = []) {
  const cat = await index()
  const reg = await registry().catch(() => ({ items: [], gog: [], drives: ['C:\\'], partial: true }))
  const games = new Map()
  const steam = p.normalize(reg.steam || p.join(env['ProgramFiles(x86)'], 'Steam'))
  function add(name, store, install = '', id = 0, knownOnly = false) {
    if (
      !name?.trim() ||
      [228980, 250820].includes(id) ||
      /^(SteamVR|Steamworks Common|Rockstar Games Launcher|Battle\.net|EA app|Epic Games Launcher|unins|DirectX)/i.test(
        name,
      )
    )
      return
    const key = norm(name.replace(/[™®]/g, '').replace(/\s+v?\d+(\.\d+)+.*$/i, ''))
    const match =
      cat.ids.get(id) ||
      cat.titles.get(key) ||
      (!knownOnly &&
        (cat.titles.get(norm(p.basename(install))) || cat.folders.get(norm(p.basename(install)))))
    if (!match && knownOnly) return
    const title = match?.title || name.trim(),
      gid = gameKey(title)
    if (!games.has(gid))
      games.set(gid, { gid, title, store, install, steamId: id || match?.id, paths: match?.saves })
  }
  const libs = await read(p.join(steam, 'steamapps', 'libraryfolders.vdf'))
  const roots = new Set([
    steam,
    ...Array.from(libs.matchAll(/"path"\s+"([^"]+)"/gi), (m) =>
      p.normalize(m[1].replaceAll('\\\\', '\\')),
    ),
  ])
  for (const root of roots) {
    const lib = p.join(root, 'steamapps')
    for (const file of await fs.readdir(lib).catch(() => [])) {
      if (!/^appmanifest_\d+\.acf$/.test(file)) continue
      const txt = await read(p.join(lib, file))
      const field = (key) => new RegExp('"' + key + '"\\s+"([^"]+)"', 'i').exec(txt)?.[1]
      const dir = p.join(lib, 'common', field('installdir') || '')
      if (await exists(dir)) add(field('name'), 'Steam', dir, Number(field('appid')))
    }
  }
  const epic = p.join(env.ProgramData, 'Epic', 'EpicGamesLauncher', 'Data', 'Manifests')
  for (const file of await fs.readdir(epic).catch(() => [])) {
    if (!file.endsWith('.item')) continue
    let e
    try {
      e = JSON.parse(await read(p.join(epic, file)))
    } catch {
      continue
    }
    if (!e.bIsIncompleteInstall && e.LaunchExecutable && (await exists(e.InstallLocation)))
      add(e.DisplayName, 'Epic Games', e.InstallLocation)
  }
  for (const g of reg.gog) if (await exists(g.path)) add(g.gameName, 'GOG', g.path)
  for (const r of reg.items) {
    const dir = typeof r.InstallLocation === 'string' ? r.InstallLocation.replaceAll('"', '').trim() : ''
    if (!/^[a-z]:\\/i.test(dir) || /^(Steam|NVIDIA .*)$/i.test(r.DisplayName) || !(await exists(dir)))
      continue
    const id = Number(/^Steam App (\d+)$/.exec(r.PSChildName)?.[1] || 0)
    const isGame =
      /\\(games|giochi|gog games|ea games|ubisoft game launcher\\games|riot games|xboxgames)\\/i.test(
        dir,
      )
    add(r.DisplayName, id ? 'Steam' : 'Windows', p.normalize(dir), id, !isGame && !id)
  }
  const launcherFolders = new Map([
    ['XboxGames', 'Xbox'],
    ['Xbox', 'Xbox'],
    ['GOG Games', 'GOG'],
    ['Epic Games', 'Epic Games'],
    ['EA Games', 'EA'],
    ['Battle.net', 'Battle.net'],
    ['Riot Games', 'Riot Games'],
    ['Ubisoft/Ubisoft Game Launcher/games', 'Ubisoft'],
  ])
  for (const drive of reg.drives) {
    for (const folder of ['Games', 'Giochi']) {
      const base = p.join(drive, folder)
      for (const d of await dirs(base)) {
        if (/^(GameSave|Steam|Emulatori|Battle.net|Epic Games|EA Games|Riot Games|Xbox)$/i.test(d))
          continue
        add(d, 'Windows', p.join(base, d), 0, true)
      }
    }
    for (const prefix of ['', 'Games', 'Giochi', 'Program Files', 'Program Files (x86)']) {
      for (const [folder, store] of launcherFolders) {
        const base = p.join(drive, prefix, folder)
        for (const d of await dirs(base)) {
          if (/^(GameSave|Launcher|DirectXRedist|Common|Games|Support|MicrosoftGameConfig)$/i.test(d))
            continue
          add(d, store, p.join(base, d), 0, store !== 'Xbox')
        }
      }
    }
  }
  for (const root of extra) for (const name of await dirs(root)) add(name, 'Windows', p.join(root, name))
  const result = [...games.values()]
  for (const game of result) {
    game.choices = await candidates(game, docs, steam)
    game.cover = await cover(steam, game.steamId)
    delete game.paths
  }
  return { games: result, partial: reg.partial }
}
module.exports = { scan, gameKey, processes, index }
