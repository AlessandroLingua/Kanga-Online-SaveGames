const { _electron } = require('playwright-core')
const p = require('node:path')
const fs = require('node:fs/promises')
const os = require('node:os')
const assert = require('node:assert/strict')
const { Vault, Folder, snapshot } = require('../app/vault.cjs')
const { gameKey } = require('../app/scan.cjs')
async function run() {
  const tmp = await fs.mkdtemp(p.join(os.tmpdir(), 'kanga-smoke-'))
  await fs.mkdir('.tmp', { recursive: true })
  const electron = await _electron.launch({
    executablePath: process.argv[2] || require('electron'),
    args: [...(process.argv[2] ? [] : ['.']), '--user-data-dir=' + p.join(tmp, 'profile')],
    timeout: 18000,
  })
  try {
    const page = await electron.firstWindow({ timeout: 15000 })
    const errors = []
    page.setDefaultTimeout(7500)
    page.on('pageerror', (e) => {
      errors.push(e.message)
      console.error(e.message)
    })
    page.on('console', (m) => {
      if (m.type() === 'error') console.log(m.text())
    })
    const click = (name) => page.getByRole('button', { name, exact: true }).first().click()
    const shot = async (name) => page.screenshot({ path: '.tmp/' + name + '.png' })
    await page.waitForSelector('main')
    await page.waitForFunction(async () => {
      const { data } = await window.kanga.call('state')
      return data.scanned && !data.busy
    })
    await page.evaluate(() => document.fonts.ready)
    await page.locator('.progress').waitFor({ state: 'detached' })
    console.log('Library:', await page.locator('.game').count())
    await shot('library')
    await click('Accedi con Google')
    await page.getByText('Crea il progetto Kanga Online Savegames').waitFor()
    await shot('google-setup')
    for (let i = 0; i < 3; i++) await click('Avanti')
    const config = p.join(tmp, 'desktop.json')
    await fs.writeFile(
      config,
      JSON.stringify({
        installed: {
          client_id: '000-test.apps.googleusercontent.com',
          client_secret: 'test-client-only',
          project_id: 'kanga-prova',
        },
      }),
    )
    await electron.evaluate(({ dialog }, file) => {
      dialog.showOpenDialog = async () => ({ filePaths: [file] })
    }, config)
    await click('Importa JSON')
    await page.getByText('Accedi al tuo Drive').waitFor()
    await shot('google-login')
    const exported = p.join(tmp, 'exported.json')
    await electron.evaluate(({ dialog }, file) => {
      dialog.showSaveDialog = async () => ({ filePath: file })
    }, exported)
    await click('Altro PC')
    await click('Esporta JSON')
    await page.getByText('Accedi al tuo Drive').waitFor()
    const transfer = await fs.readFile(exported, 'utf8')
    assert.equal(JSON.parse(transfer).installed.project_id, 'kanga-prova')
    assert.equal(JSON.parse(transfer).installed.refresh_token, undefined)
    await click('Configura')
    await click('Incolla JSON')
    await page.getByLabel('JSON del client desktop').fill(JSON.stringify(JSON.parse(transfer)))
    await click('Salva client')
    await page.getByText('Accedi al tuo Drive').waitFor()
    assert.ok(
      !(await fs.readFile(p.join(tmp, 'profile', 'settings.json'), 'utf8')).includes('test-client-only'),
    )
    await page.keyboard.press('Escape')
    await click('Collega cloud')
    await shot('cloud')
    await click('Annulla')
    await click('Aggiungi gioco')
    const root = p.join(tmp, 'mock-saves')
    await fs.mkdir(root)
    await fs.writeFile(p.join(root, 'slot.sav'), 'partita prova')
    await electron.evaluate(({ dialog }, dir) => {
      dialog.showOpenDialog = async () => ({ filePaths: [dir] })
    }, root)
    await page.locator('dialog input').fill('Prova Kanga')
    await click('Sfoglia cartelle')
    await click('Collega cartella')
    await click('Salva in locale').catch(async (e) => {
      console.log(await page.locator('dialog').innerText())
      throw e
    })
    await page.locator('dialog .synced').waitFor()
    await click('Nuovo profilo')
    await page.locator('dialog input').fill('Seconda partita')
    await click('Conferma')
    await page.locator('dialog button.selected', { hasText: 'Seconda partita' }).waitFor()
    await shot('details')
    await page.keyboard.press('Escape')
    await electron.evaluate(({ shell }) => {
      const request = global.fetch
      shell.openExternal = async (url) => {
        const q = new URL(url).searchParams
        if (q.get('client_id') !== '000-test.apps.googleusercontent.com')
          throw Error('Client imprevisto')
        await request(q.get('redirect_uri') + '?code=mock&state=' + q.get('state'))
      }
      const files = []
      let exists = false
      global.fetch = async (url, { method, headers, body }) => {
        const u = new URL(url)
        if (u.hostname === 'oauth2.googleapis.com')
          return Response.json({
            access_token: 'test-access-only',
            refresh_token: 'test-refresh-only',
            expires_in: 3600,
          })
        if (u.pathname.endsWith('/about'))
          return Response.json({ user: { permissionId: 'mock', emailAddress: 'test@example.com' } })
        if (u.searchParams.get('uploadType') === 'multipart') {
          const first = body.indexOf('\r\n\r\n') + 4
          const { name } = JSON.parse(body.subarray(first, body.indexOf('\r\n--', first)).toString())
          const size =
            body.indexOf('\r\n--' + headers['Content-Type'].split('boundary=')[1] + '--') -
            body.indexOf('\r\n\r\n', first) -
            4
          const row = { name, id: 'file' + files.length, size: String(size) }
          files.push(row)
          return Response.json(row)
        }
        if (method === 'POST') {
          exists = true
          return Response.json({ id: 'folder' })
        }
        if (u.searchParams.get('q')?.includes('mimeType'))
          return Response.json({ files: exists ? [{ id: 'folder' }] : [] })
        return Response.json({ files })
      }
    })
    await click('Accedi con Google')
    await page.getByText('Google Drive collegato', { exact: true }).waitFor()
    await click('Salva tutto su Drive')
    await click('Conferma caricamento')
    await page.getByText(/1 di 1 giochi aggiornati/).waitFor()
    await shot('google-linked')
    const visibleState = await page.evaluate(() => window.kanga.call('state'))
    assert.equal(visibleState.data.history.filter((r) => !r.source).length, 2)
    for (const secret of ['test-access-only', 'test-refresh-only', 'test-client-only']) {
      assert.ok(!JSON.stringify(visibleState).includes(secret))
      assert.ok(!(await fs.readFile(p.join(tmp, 'profile', 'settings.json'), 'utf8')).includes(secret))
    }
    await click('Scollega')
    await click('Scollega')
    await page.locator('dialog').waitFor({ state: 'detached' })
    const cloud = p.join(tmp, 'cloud')
    const other = p.join(tmp, 'other')
    const shared = p.join(cloud, 'Kanga-v1')
    await fs.mkdir(shared, { recursive: true })
    await fs.mkdir(other)
    await fs.writeFile(p.join(other, 'slot.sav'), 'sul portatile')
    const vault = new Vault(new Folder(shared))
    await vault.refresh()
    await vault.publish(
      { gid: gameKey('Prova Kanga'), title: 'Prova Kanga' },
      'Seconda partita',
      await snapshot(other),
      'Portatile',
      'Primo salvataggio',
      [],
      other,
    )
    await electron.evaluate(({ dialog }, dir) => {
      dialog.showOpenDialog = async () => ({ filePaths: [dir] })
    }, cloud)
    await click('Collega cloud')
    await click('Scegli cartella sincronizzata')
    await click('Collega')
    await page.locator('.game .conflict').waitFor()
    await page.locator('.game .conflict').click()
    await page.locator('.comparegrid').waitFor()
    await shot('conflict')
    await click('Usa questa versione')
    await click('Conferma')
    await page.locator('dialog .synced').waitFor()
    assert.equal(await fs.readFile(p.join(root, 'slot.sav'), 'utf8'), 'sul portatile')
    await page.keyboard.press('Escape')
    await click('Impostazioni')
    await shot('settings')
    assert.deepEqual(errors, [])
    console.log('Smoke passed')
  } finally {
    await electron.close()
    await fs.rm(tmp, { recursive: true, force: true, maxRetries: 4 }).catch(() => {})
  }
}
run().catch((e) => {
  console.error(e)
  process.exitCode = 1
})
