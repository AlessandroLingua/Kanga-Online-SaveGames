const http = require('node:http')
const { randomBytes, createHash } = require('node:crypto')
const { assert } = require('./vault.cjs')
const scope = 'https://www.googleapis.com/auth/drive.file'
const retry = 'Sessione Google scaduta o revocata. In Gestisci cloud scegli Accedi con Google.'
const links = Object.freeze({
  project: 'https://console.cloud.google.com/projectcreate',
  api: 'https://console.cloud.google.com/apis/library/drive.googleapis.com',
  branding: 'https://console.cloud.google.com/auth/branding',
  users: 'https://console.cloud.google.com/auth/audience',
  scopes: 'https://console.cloud.google.com/auth/scopes',
  client: 'https://console.cloud.google.com/auth/clients/create',
  grants: 'https://myaccount.google.com/connections',
})
function parseClient(text) {
  let json
  try {
    json = JSON.parse(text.replace(/^\uFEFF/, ''))
  } catch {
    throw Error('File JSON non valido. Scarica il client da Google Cloud.')
  }
  const { client_id, client_secret, project_id } = json?.installed || {}
  assert(
    typeof client_id === 'string' &&
      /^[a-z0-9-]+\.apps\.googleusercontent\.com$/i.test(client_id) &&
      typeof client_secret === 'string' &&
      client_secret.length > 0 &&
      client_secret.length < 512,
    'Seleziona il JSON di un client OAuth di tipo App desktop. I client Web e gli account di servizio non sono compatibili.',
  )
  // Never take endpoints or redirect URIs from an imported file.
  return {
    client_id,
    client_secret,
    project: typeof project_id === 'string' ? project_id.slice(0, 100) : 'Kanga',
  }
}
async function token(client, params, signal) {
  const response = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    redirect: 'error',
    signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(30000)]) : AbortSignal.timeout(30000),
    body: new URLSearchParams({
      client_id: client.client_id,
      client_secret: client.client_secret,
      ...params,
    }),
  })
  const json = await response.json().catch(() => ({}))
  if (json.error === 'invalid_grant') throw Error(retry)
  if (json.error === 'invalid_client' || json.error === 'deleted_client')
    throw Error('Client non valido. Importa nuovamente il JSON da Google Cloud.')
  assert(
    response.ok && json.access_token,
    'Google non ha completato l’accesso. Controlla la configurazione e riprova.',
  )
  assert(
    !json.scope || json.scope.split(' ').includes(scope),
    'Autorizza l’accesso ai file di Kanga su Google Drive.',
  )
  return json
}
function callback(openExternal, client, challenge, signal) {
  return new Promise((resolve, reject) => {
    const state = randomBytes(32).toString('base64url')
    let settled = false,
      redirect
    const stop = () => finish(Error('Accesso annullato.'))
    const timer = setTimeout(
      () => finish(Error('Tempo scaduto. Avvia un nuovo accesso a Google.')),
      300000,
    )
    function finish(error, code) {
      if (settled) return
      settled = true
      clearTimeout(timer)
      signal.removeEventListener('abort', stop)
      server.close()
      server.closeIdleConnections()
      if (error) reject(error)
      else resolve({ code, redirect_uri: redirect })
    }
    const server = http.createServer({ requestTimeout: 10000, headersTimeout: 10000 }, (req, res) => {
      const params = new URLSearchParams(req.url.slice(req.url.indexOf('?') + 1))
      res.setHeader('Cache-Control', 'no-store')
      res.setHeader('Content-Security-Policy', "default-src 'none'")
      res.setHeader('Referrer-Policy', 'no-referrer')
      res.setHeader('Content-Type', 'text/plain; charset=utf-8')
      res.setHeader('Connection', 'close')
      if (
        settled ||
        req.method !== 'GET' ||
        !req.url.startsWith('/?') ||
        req.headers.host !== new URL(redirect).host ||
        params.get('state') !== state
      ) {
        res.writeHead(400).end('Richiesta non valida.')
        return
      }
      const code = params.get('code')
      if (!code || params.has('error')) {
        res.end('Accesso non autorizzato. Torna a Kanga Online Savegames.')
        finish(
          Error(
            'Accesso a Google non autorizzato. Se il progetto è in test aggiungi il tuo account agli utenti di prova.',
          ),
        )
        return
      }
      res.end(
        'Risposta ricevuta. Puoi chiudere questa scheda e tornare a Kanga Online Savegames per verificare il collegamento.',
      )
      finish(null, code)
    })
    server.on('error', () => finish(Error('Impossibile avviare il collegamento locale con Google.')))
    server.listen(0, '127.0.0.1', async () => {
      if (signal.aborted) return stop()
      signal.addEventListener('abort', stop, { once: true })
      redirect = 'http://127.0.0.1:' + server.address().port + '/'
      const params = new URLSearchParams({
        client_id: client.client_id,
        redirect_uri: redirect,
        response_type: 'code',
        code_challenge: challenge,
        code_challenge_method: 'S256',
        scope,
        state,
        access_type: 'offline',
        prompt: 'consent select_account',
      })
      try {
        await openExternal('https://accounts.google.com/o/oauth2/v2/auth?' + params)
      } catch {
        finish(Error('Impossibile aprire il browser. Verifica il browser predefinito.'))
      }
    })
  })
}
async function login(client, openExternal, signal) {
  const verifier = randomBytes(64).toString('base64url')
  const challenge = createHash('sha256').update(verifier).digest('base64url')
  const grant = await callback(openExternal, client, challenge, signal)
  const json = await token(
    client,
    { ...grant, code_verifier: verifier, grant_type: 'authorization_code' },
    signal,
  )
  assert(json.refresh_token, 'Google non ha concesso l’accesso in background. Riprova ad accedere.')
  return json
}
module.exports = { parseClient, links, login, token, retry, scope }
