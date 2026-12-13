import React, { useRef, useState } from 'react'
import {
  ArrowUpRight,
  Check,
  ChevronRight,
  CloudUpload,
  FileJson,
  LoaderCircle,
  ShieldCheck,
} from 'lucide-react'
import '@fontsource/roboto/latin-500.css'

export function GoogleButton({ onClick, disabled }) {
  return (
    <button className="google-login" onClick={onClick} disabled={disabled}>
      <svg viewBox="0 0 48 48" aria-hidden="true">
        <path
          fill="#EA4335"
          d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
        />
        <path
          fill="#4285F4"
          d="M46.98 24.55c0-1.57-.14-3.09-.38-4.55H24v9.02h12.94a11.07 11.07 0 0 1-4.8 7.24l7.73 6c4.51-4.18 7.11-10.36 7.11-17.71z"
        />
        <path
          fill="#FBBC05"
          d="M10.54 28.59a14.39 14.39 0 0 1 0-9.18l-7.98-6.19A23.99 23.99 0 0 0 0 24c0 3.87.92 7.53 2.56 10.78l7.98-6.19z"
        />
        <path
          fill="#34A853"
          d="M24 48c6.48 0 11.93-2.13 15.87-5.74l-7.73-6c-2.15 1.45-4.92 2.24-8.14 2.24-6.26 0-11.57-4.22-13.46-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
        />
      </svg>
      Accedi con Google
    </button>
  )
}
const steps = [
  {
    label: 'Progetto',
    title: 'Crea il progetto Kanga Online Savegames',
    text: 'Accedi a Google Cloud con il tuo account. Crea un progetto chiamato Kanga Online Savegames e selezionalo in alto nella console. Se ne hai già uno dedicato, selezionalo e prosegui.',
    links: [['project', 'Crea progetto']],
  },
  {
    label: 'Drive',
    title: 'Abilita Google Drive API',
    text: 'Apri la pagina del servizio e verifica che sia selezionato il progetto Kanga Online Savegames. Premi “Abilita”. Se compare “Gestisci”, il servizio è già attivo.',
    links: [['api', 'Apri Google Drive API']],
  },
  {
    label: 'Consenso',
    title: 'Autorizza il tuo account',
    text: 'In Google Auth Platform scegli “Inizia”. Indica Kanga Online Savegames, la tua email di supporto e di contatto, poi seleziona il pubblico esterno. Salva e aggiungi il tuo indirizzo agli utenti di prova. In Accesso ai dati aggiungi solo l’ambito drive.file.',
    links: [
      ['branding', 'Configura app'],
      ['users', 'Utenti di prova'],
      ['scopes', 'Accesso ai dati'],
    ],
  },
  {
    label: 'Client',
    title: 'Scarica il client per Windows',
    text: 'Crea un client OAuth di tipo “App desktop” e chiamalo Kanga Online Savegames. Scarica subito il JSON e custodiscilo. Importa lo stesso file su ogni PC, senza condividere il tuo accesso personale.',
    links: [['client', 'Crea client OAuth']],
  },
]

export function GooglePanel({ d, call }) {
  const [step, go] = useState(0)
  const [setup, wizard] = useState(!d.project)
  const [confirm, ask] = useState(false)
  const [report, setReport] = useState('')
  const [manual, setManual] = useState(false)
  const [exporting, setExporting] = useState(false)
  const clientText = useRef(null)
  const current = steps[step]
  const link = (key) => call('googleLink', { key })
  const linked = d.cloud?.type === 'google'
  const count = d.games.filter((g) => g.root).length
  async function saveManual(e) {
    e.preventDefault()
    const json = clientText.current.value
    clientText.current.value = ''
    const result = await call('googleManual', { json })
    if (result?.project) {
      setManual(false)
      wizard(false)
    }
  }
  async function load() {
    const result = await call('googleImport')
    if (result?.project) wizard(false)
  }
  async function backup() {
    const result = await call('driveBackup')
    if (!result) return
    const games = result.games.filter((g) => g.root)
    const done = games.filter((g) => g.status === 'synced').length
    const conflicts = games.filter((g) => g.status === 'conflict').length
    setReport(
      done +
        ' di ' +
        games.length +
        ' giochi aggiornati. ' +
        (conflicts ? conflicts + ' da confrontare in Conflitti. ' : '') +
        (games.length - done > conflicts ? 'Verifica gli altri titoli nella libreria.' : ''),
    )
    ask(false)
  }
  if (d.authorizing)
    return (
      <div className="google-wait">
        <LoaderCircle className="spin" />
        <h3>Completa l’accesso nel browser</h3>
        <p>
          Seleziona l’account e consenti a Kanga di gestire i suoi file su Drive. Questa finestra si
          aggiornerà da sola.
        </p>
        <button onClick={() => call('googleCancel')}>Annulla accesso</button>
      </div>
    )
  if (manual)
    return (
      <form onSubmit={saveManual}>
        <h3>Importa il client desktop</h3>
        <p>
          Incolla il contenuto del JSON di Google Cloud. Sarà protetto da Windows su questo PC. Non
          inserire la password del tuo account.
        </p>
        <label>
          JSON del client desktop
          <input
            required
            type="password"
            maxLength={65536}
            autoComplete="off"
            spellCheck={false}
            ref={clientText}
            placeholder="Incolla il JSON qui"
          />
        </label>
        <div className="actions">
          <button type="button" onClick={() => setManual(false)}>
            Indietro
          </button>
          <button type="submit" className="primary" disabled={d.busy}>
            Salva client
          </button>
        </div>
      </form>
    )
  if (exporting)
    return (
      <>
        <h3>Configura un altro PC</h3>
        <p>
          Esporta il client desktop di {d.project} in un file JSON senza cifratura. Custodiscilo in una
          posizione privata. Il file non contiene la sessione Google o i tuoi salvataggi.
        </p>
        <p>Sull’altro PC premi Accedi con Google, scegli Importa JSON e accedi con lo stesso account.</p>
        <div className="actions">
          <button onClick={() => setExporting(false)}>Indietro</button>
          <button
            className="primary"
            disabled={d.busy}
            onClick={async () => {
              if (await call('googleExport')) setExporting(false)
            }}
          >
            Esporta JSON
          </button>
        </div>
      </>
    )
  if (setup)
    return (
      <>
        <div className="line">
          <strong>Configurazione iniziale</strong>
          <small>Passaggio {step + 1} di 4</small>
        </div>
        <div className="google-steps">
          {steps.map(({ label }, i) => (
            <button
              key={i}
              className={i === step ? 'current' : ''}
              onClick={() => go(i)}
              aria-current={i === step ? 'step' : undefined}
            >
              {label}
            </button>
          ))}
        </div>
        <section className="google-step">
          <h3>{current.title}</h3>
          <p>{current.text}</p>
          <div className="actions">
            {current.links.map(([key, title]) => (
              <button key={key} onClick={() => link(key)}>
                {title}
                <ArrowUpRight />
              </button>
            ))}
          </div>
          {step === 2 && <small>In modalità test Google richiede un nuovo accesso ogni 7 giorni.</small>}
        </section>
        <div className="actions google-nav">
          {step > 0 && (
            <button className="flat" onClick={() => go(step - 1)}>
              Indietro
            </button>
          )}
          <span className="grow" />
          <button className="flat" onClick={() => setManual(true)} disabled={d.busy}>
            Incolla JSON
          </button>
          <button className={step === 3 ? 'primary' : 'flat'} onClick={load} disabled={d.busy}>
            <FileJson />
            Importa JSON
          </button>
          {step < 3 && (
            <button className="primary" onClick={() => go(step + 1)}>
              Avanti
              <ChevronRight />
            </button>
          )}
        </div>
        {d.project ? (
          <button className="flat" onClick={() => wizard(false)}>
            Torna al client attuale
          </button>
        ) : (
          <small>Hai già configurato Kanga su un altro PC? Importa direttamente il suo file JSON.</small>
        )}
      </>
    )
  if (d.progress)
    return (
      <div className="google-wait">
        <LoaderCircle className="spin" />
        <h3>Salvataggio su Drive</h3>
        <p>{d.progress}</p>
      </div>
    )
  if (confirm)
    return (
      <>
        <h3>Salva su Google Drive</h3>
        <p>
          Carica su <b>{d.cloud.email}</b> i file correnti e la cronologia locale di tutti i {count}{' '}
          giochi collegati e visibili, inclusi i profili. Chiudi i giochi prima di procedere.
        </p>
        <p>
          I salvataggi divergenti richiederanno una scelta. Questa operazione non sostituisce i file sul
          PC e non attiva la sincronizzazione automatica.
        </p>
        <div className="actions">
          <button onClick={() => ask(false)}>Indietro</button>
          <button disabled={d.busy} className="primary" onClick={backup}>
            <CloudUpload />
            Conferma caricamento
          </button>
        </div>
      </>
    )
  return (
    <>
      {linked ? (
        <>
          <div className="line">
            <strong className="ready">
              <Check /> Google Drive collegato
            </strong>
            <button className="flat" onClick={() => link('drive')}>
              Apri Drive
              <ArrowUpRight />
            </button>
          </div>
          <p>{d.cloud.email} · Kanga Online Savegames</p>
          {count ? (
            <button className="primary" disabled={d.busy} onClick={() => ask(true)}>
              <CloudUpload />
              Salva tutto su Drive
            </button>
          ) : (
            <p>Apri un gioco nella libreria e collega la sua cartella per iniziare.</p>
          )}
          {report && <p role="status">{report}</p>}
          <p>
            Per mantenere aggiornate le partite, attiva la sincronizzazione automatica nelle schede dei
            giochi su ciascun PC.
          </p>
        </>
      ) : (
        <>
          <h3>Accedi al tuo Drive</h3>
          <p>
            Usa lo stesso account su ciascun PC. Kanga creerà la cartella privata{' '}
            <b>Kanga Online Savegames</b>. Non occorre installare Drive per computer.
          </p>
        </>
      )}
      {d.warning && linked && <p className="warn">{d.warning}</p>}
      <div className="google-client">
        <small>Client OAuth · {d.project}</small>
        <button className="flat" onClick={() => setExporting(true)} disabled={d.busy}>
          Altro PC
        </button>
        <button className="flat" disabled={d.busy} onClick={() => wizard(true)}>
          Configura
        </button>
      </div>
      <div className="actions">
        <GoogleButton
          disabled={d.busy}
          onClick={() => {
            setReport('')
            call('googleLogin')
          }}
        />
        {linked && <small>Rinnova l’accesso o cambia account</small>}
      </div>
      <div className="notice">
        <ShieldCheck />
        Kanga usa solo i file Drive creati o aperti con l’app. Salva i dati compressi senza ulteriore
        cifratura. Le credenziali sono protette su questo PC da Windows.
      </div>
    </>
  )
}
