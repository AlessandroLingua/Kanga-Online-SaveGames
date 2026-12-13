import React, { useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import {
  LibraryBig,
  History,
  Cloud,
  CloudOff,
  CloudUpload,
  CloudDownload,
  Monitor,
  ScanLine,
  Plus,
  ChevronDown,
  ChevronRight,
  Check,
  FolderOpen,
  RefreshCw,
  Search,
  LayoutGrid,
  List,
  HardDrive,
  Gamepad2,
  FolderSearch,
  LoaderCircle,
  Play,
  X,
  ArrowRight,
  TriangleAlert,
  GitFork,
  ArchiveRestore,
  FolderPlus,
  EyeOff,
  ShieldCheck,
  Save,
  Layers,
  Clock3,
  Power,
  RotateCcw,
  Settings,
  CloudCheck,
  CheckCircle2,
  Info,
  SlidersHorizontal,
} from 'lucide-react'
import pad from '../assets/pad.png'
import { GoogleButton, GooglePanel } from './Google'
import './style.css'

const api = window.kanga
const date = (t) =>
  t ? new Date(t).toLocaleString('it-IT', { dateStyle: 'short', timeStyle: 'medium' }) : '—'
function bytes(n) {
  const u = ['B', 'KB', 'MB', 'GB', 'TB']
  const i = Math.min(4, Math.max(0, Math.floor(Math.log(n || 1) / Math.log(1024))))
  return (n / 1024 ** i).toLocaleString('it-IT', { maximumFractionDigits: 1 }) + ' ' + u[i]
}
const labels = {
  conflict: 'In conflitto',
  missing: 'Archivio incompleto',
  upload: 'Da salvare',
  download: 'Da scaricare',
  synced: 'Aggiornato',
  empty: 'Nessun file',
  error: 'Da verificare',
  ready: 'Cartella trovata',
  unknown: 'Cerca cartella',
  remote: 'Solo archivio',
}
const status = (g) =>
  g.status || (g.choices.length ? 'ready' : g.store === 'Archivio' ? 'remote' : 'unknown')
const icons = {
  conflict: GitFork,
  error: TriangleAlert,
  missing: TriangleAlert,
  upload: CloudUpload,
  download: CloudDownload,
  empty: FolderOpen,
  ready: HardDrive,
  unknown: FolderSearch,
  synced: CloudCheck,
  remote: Cloud,
}
function Badge({ game }) {
  const s = status(game),
    Icon = icons[s]
  return (
    <span className={'badge ' + s}>
      <Icon size={15} />
      {labels[s]}
    </span>
  )
}
function Toggle({ on, change, label }) {
  return (
    <button
      role="switch"
      aria-label={label}
      aria-checked={!!on}
      className={'toggle ' + (on ? 'on' : '')}
      onClick={() => change(!on)}
    >
      <i />
    </button>
  )
}
function Modal({ title, close, children, wide = false }) {
  const node = useRef()
  useEffect(() => {
    const d = node.current
    d.showModal()
    return () => d.close()
  }, [])
  return (
    <dialog
      className={wide ? 'wide' : ''}
      ref={node}
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
      onClick={(e) => {
        if (e.target === node.current) close()
      }}
    >
      <div>
        <header>
          <h2>{title}</h2>
          <button className="icon" aria-label="Chiudi" onClick={close}>
            <X />
          </button>
        </header>
        <div className="body">{children}</div>
      </div>
    </dialog>
  )
}
function Art({ g }) {
  return (
    <div className={'art v' + (parseInt(g.gid.slice(-2), 16) % 6)}>
      {g.cover ? (
        <img src={g.cover} alt="" />
      ) : (
        <div className="fallback">
          <Gamepad2 size={30} />
          <b>{g.title}</b>
        </div>
      )}
    </div>
  )
}
function Game({ g, open }) {
  return (
    <button className="game" onClick={open} title={g.title}>
      <Art g={g} />
      <div className="cardbody">
        <div className="line">
          <strong>{g.title}</strong>
          <ChevronRight size={17} />
        </div>
        <div className="line">
          <Badge game={g} />
          <small>{g.store}</small>
        </div>
      </div>
    </button>
  )
}
function Audit({ row, local, device }) {
  return (
    <div className="audit">
      <strong>{local ? device : row.device}</strong>
      <span>Ultima modifica</span>
      <b>{date(row.mtime)}</b>
      {!local && (
        <>
          <span>Archiviato</span>
          <b>{date(row.at)}</b>
        </>
      )}
      <span>Contenuto</span>
      <b>
        {row.count} file · {bytes(row.total)}
      </b>
      <span>SHA-256</span>
      <code title={row.digest}>{row.digest.slice(0, 12)}</code>
      {!local && (
        <>
          <span>Versione</span>
          <code title={row.id}>{row.id.slice(0, 12)}</code>
        </>
      )}
    </div>
  )
}
function Versions({ rows, restore, open }) {
  if (!rows.length)
    return <p className="emptyline">Le versioni compariranno qui dopo il primo salvataggio.</p>
  return (
    <div className="versions">
      {rows.map((r) => (
        <details key={r.id}>
          <summary>
            <Clock3 size={17} />
            <div className="grow">
              <strong>{open ? r.title : r.note}</strong>
              <small>
                {open ? r.note + ' · ' : ''}
                {r.slot} · {r.device}
                {r.source ? ' · Locale' : ''}
              </small>
            </div>
            <span className="stamp">
              {date(r.at)}
              <small>
                {r.count} file · {bytes(r.total)}
              </small>
            </span>
            <ChevronDown size={16} />
          </summary>
          <div className="version-info">
            <Audit row={r} />
            {r.parents.length > 0 && <p>Deriva da {r.parents.map((s) => s.slice(0, 8)).join(', ')}</p>}
            {open ? (
              <button onClick={() => open(r.gid)}>
                Apri gioco <ArrowRight />
              </button>
            ) : (
              restore && (
                <button onClick={() => restore(r)}>
                  <ArchiveRestore />
                  Ripristina versione
                </button>
              )
            )}
          </div>
        </details>
      ))}
    </div>
  )
}
const serviceName = (cloud) =>
  ({ dav: 'WebDAV', google: 'Google Drive', folder: 'Cartella cloud' })[cloud?.type] || 'Archivio locale'
function Connect({ call, pick, d, close, direct }) {
  const { cloud } = d
  const [type, setType] = useState(direct ? 'google' : cloud?.type || 'folder')
  const dismiss = () => {
    if (d.authorizing) call('googleCancel')
    close()
  }
  const [path, setPath] = useState('')
  const [url, setUrl] = useState(cloud?.url || '')
  const [user, setUser] = useState(cloud?.user || '')
  const [password, setPassword] = useState('')
  const [unlink, setUnlink] = useState(false)
  const connect = async () => {
    if (
      await call(
        'connect',
        { type: unlink ? 'local' : type, path, url, user, password },
        unlink ? 'Archivio scollegato' : 'Archivio collegato',
      )
    )
      close()
  }
  return (
    <Modal
      title={unlink ? 'Scollega cloud' : cloud ? 'Gestisci cloud' : 'Collega il cloud'}
      close={dismiss}
    >
      {unlink ? (
        <p>
          I file online resteranno intatti. Su questo PC tornerai all’archivio locale e la
          sincronizzazione automatica verrà disattivata.
          {cloud?.type === 'google' && (
            <>
              {' '}
              Kanga rimuoverà il token di questo PC. Per revocare l’accesso anche sugli altri PC usa le{' '}
              <button className="flat" onClick={() => call('googleLink', { key: 'grants' })}>
                connessioni Google
              </button>
              .
            </>
          )}
        </p>
      ) : (
        <>
          {!d.authorizing && !d.progress && (
            <div className="tabs">
              {[
                ['google', 'Google Drive'],
                ['folder', 'Cartella cloud'],
                ['dav', 'WebDAV'],
              ].map(([key, title]) => (
                <button key={key} className={type === key ? 'active' : ''} onClick={() => setType(key)}>
                  {title}
                </button>
              ))}
            </div>
          )}
          {type === 'google' ? (
            <GooglePanel d={d} call={call} />
          ) : type === 'folder' ? (
            <>
              <p>
                Scegli una cartella già sincronizzata da OneDrive, Google Drive, Dropbox o un servizio
                simile. Usa la stessa cartella su ogni PC.
              </p>
              <button
                className="path"
                onClick={async () => {
                  const v = await pick('Cartella sincronizzata dal tuo servizio cloud')
                  if (v) setPath(v)
                }}
              >
                <FolderOpen />
                {path || 'Scegli cartella sincronizzata'}
              </button>
              <p>
                Kanga creerà la sottocartella <b>Kanga-v1</b>. Tienila disponibile offline. Prima di
                cambiare PC, attendi che il servizio abbia completato il trasferimento.
              </p>
            </>
          ) : (
            <>
              <p>
                Indica l’URL della cartella WebDAV personale, per esempio quella di Nextcloud. Usa una
                password per applicazioni.
              </p>
              <label>
                URL WebDAV
                <input
                  placeholder="https://cloud.example/remote.php/dav/files/utente/"
                  value={url}
                  onChange={(e) => setUrl(e.target.value)}
                />
              </label>
              <label>
                Utente
                <input value={user} onChange={(e) => setUser(e.target.value)} />
              </label>
              <label>
                Password applicazione
                <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} />
              </label>
            </>
          )}
          {type !== 'google' && (
            <div className="notice">
              <ShieldCheck />
              Collega solo uno spazio privato e fidato. I salvataggi sono compressi, senza cifratura
              aggiuntiva. Attiva la sincronizzazione per ciascun gioco dopo il collegamento.
            </div>
          )}
        </>
      )}
      {!d.authorizing && !d.progress && (
        <footer>
          {cloud && !unlink && (
            <button className="danger flat" onClick={() => setUnlink(true)}>
              Scollega
            </button>
          )}
          <span className="grow" />
          <button onClick={close}>{type === 'google' && !unlink ? 'Chiudi' : 'Annulla'}</button>
          {(type !== 'google' || unlink) && (
            <button
              className="primary"
              disabled={!unlink && (type === 'folder' ? !path : !url || !user || !password)}
              onClick={connect}
            >
              {unlink ? 'Scollega' : 'Collega'}
            </button>
          )}
        </footer>
      )}
    </Modal>
  )
}
function Bind({ g, pick, call, done, close }) {
  const [path, setPath] = useState(g?.root || g?.choices[0] || '')
  const [title, setTitle] = useState(g?.title || '')
  const choices = [...new Set([...(g?.choices || []), g?.root, path].filter(Boolean))]
  async function bind() {
    const data = await call('bind', { title, path, gid: g?.gid })
    if (data) done(g?.gid || data.games.find((x) => x.root === path)?.gid)
  }
  return (
    <Modal title={g?.title || 'Aggiungi gioco'} close={close}>
      {!g && (
        <label>
          Nome del gioco
          <input
            placeholder="Usa lo stesso nome su ogni PC"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            maxLength={150}
          />
        </label>
      )}
      <h3>Cartella dei salvataggi</h3>
      <p>
        {choices.length
          ? 'Verifica il percorso prima di continuare.'
          : 'Indica dove il gioco salva i progressi. Se non trovi la cartella, crea prima un salvataggio nel gioco.'}{' '}
        Scegli una cartella dedicata esclusivamente ai salvataggi.
      </p>
      {choices.map((c) => (
        <div key={c} className={'choice ' + (path === c ? 'selected' : '')}>
          <button className="flat grow" onClick={() => setPath(c)}>
            {path === c ? <CheckCircle2 /> : <FolderOpen />}
            {c}
          </button>
          {g && (
            <button
              className="icon"
              title="Apri cartella"
              onClick={() => call('open', { gid: g.gid, path: c })}
            >
              <FolderOpen />
            </button>
          )}
        </div>
      ))}
      <button
        className="path"
        onClick={async () => {
          const v = await pick('Seleziona la cartella dei salvataggi')
          if (v) setPath(v)
        }}
      >
        <FolderPlus />
        {choices.length ? 'Scegli un’altra cartella' : 'Sfoglia cartelle'}
      </button>
      <div className="notice">
        <Info />
        Il collegamento legge i file senza trasferirli. Durante il ripristino verrà sostituito tutto il
        contenuto della cartella, inclusi eventuali file extra.
      </div>
      <footer>
        {g && (
          <button
            className="flat"
            onClick={async () => {
              if (await call('hide', { gid: g.gid })) done()
            }}
          >
            <EyeOff />
            Nascondi
          </button>
        )}
        <span className="grow" />
        <button onClick={close}>Annulla</button>
        <button className="primary" disabled={!title.trim() || !path} onClick={bind}>
          Collega cartella
        </button>
      </footer>
    </Modal>
  )
}
function Compare({ g, device, decide, cloud }) {
  const versions = [{ ...g.local, local: true, id: 'local' }, ...g.heads]
  const max = Math.max(...versions.map((r) => r.mtime))
  return (
    <div className="compare">
      <h3>
        <GitFork /> Quale salvataggio vuoi usare?
      </h3>
      <p>
        Le versioni sono diverse. Confronta la modifica dei file e il PC di origine. Gli orari dipendono
        dagli orologi dei dispositivi. Le alternative restano in cronologia.
      </p>
      {g.previous && (
        <p>
          Ultima versione condivisa con questo PC · {date(g.previous.at)} · {g.previous.id.slice(0, 8)}
        </p>
      )}
      <div className="comparegrid">
        {versions.map((r) => (
          <section key={r.id}>
            <div className="line">
              <b>{r.local ? 'Locale' : cloud ? 'Cloud' : 'Archivio'}</b>
              {r.mtime === max && versions.filter((v) => v.mtime === max).length === 1 && (
                <small>Modifica più recente</small>
              )}
            </div>
            <Audit row={r} local={r.local} device={device} />
            <button disabled={!r.count} onClick={() => decide(r)}>
              {r.local ? 'Usa locale' : 'Usa questa versione'}
            </button>
          </section>
        ))}
      </div>
    </div>
  )
}
function Detail({ g, d, call, pick, close, bind }) {
  const [sub, set] = useState(null)
  const [name, rename] = useState('')
  const gid = g.gid
  const rows = d.history.filter((r) => r.gid === gid)
  const ask = (action, title, options = {}) => {
    rename('')
    set({ action, title, token: g.token, ...options })
  }
  const run = async (action, options = {}) => {
    const data = await call('run', { gid, action, token: g.token, ...options })
    if (data) set(null)
  }
  const problem = ['conflict', 'error', 'missing'].includes(g.status)
  const pending = g.status === 'download'
  const cloud = d.cloud ? 'cloud' : 'archivio locale'
  const requestSync = () =>
    pending
      ? ask('sync', 'Scarica salvataggio', {
          info:
            'Usa la versione di ' +
            g.heads[0].device +
            ' del ' +
            date(g.heads[0].mtime) +
            ' su questo PC.',
        })
      : run('sync')
  return (
    <Modal title={g.title} close={sub ? () => set(null) : close} wide={!sub}>
      {sub ? (
        <>
          <h3>{sub.title}</h3>
          {sub.input ? (
            <label>
              {sub.input}
              <input autoFocus value={name} onChange={(e) => rename(e.target.value)} maxLength={60} />
            </label>
          ) : null}
          <p>{sub.info}</p>
          {sub.row && <Audit row={sub.row} local={sub.row.local} device={d.device} />}
          {sub.replace !== false && (
            <div className="notice">
              <TriangleAlert />
              Chiudi il gioco. Il contenuto della cartella sarà sostituito. Kanga conserverà una copia
              locale dei file presenti.
            </div>
          )}
          <footer>
            <button onClick={() => set(null)}>Annulla</button>
            <button
              className="primary"
              disabled={sub.input && !name.trim()}
              onClick={() =>
                run(sub.action, {
                  token: sub.token,
                  source: sub.source,
                  value: sub.input ? name : sub.value,
                })
              }
            >
              Conferma
            </button>
          </footer>
        </>
      ) : (
        <>
          <div className="line">
            <Badge game={g} />
            <button className="flat" onClick={() => call('check')}>
              <RefreshCw />
              Verifica
            </button>
          </div>
          <div className="line">
            <button
              className="flat filepath"
              title="Apri cartella"
              onClick={() => call('open', { gid, path: g.root })}
            >
              <FolderOpen />
              {g.root}
            </button>
            <button className="flat" onClick={bind}>
              Cambia
            </button>
          </div>
          {g.local && (
            <p>
              {g.local.count} file · {bytes(g.local.total)} · Modifica locale {date(g.local.mtime)}
            </p>
          )}
          {g.status === 'conflict' ? (
            <Compare
              g={g}
              cloud={d.cloud}
              device={d.device}
              decide={(r) =>
                ask('resolve', r.local ? 'Usa la copia locale' : 'Usa la versione archiviata', {
                  row: r,
                  value: r.id,
                  replace: !r.local,
                  info: 'Questa scelta diventerà la versione corrente per il profilo ' + g.slot + '.',
                })
              }
            />
          ) : g.error ? (
            <p className="warn">{g.error}</p>
          ) : g.status === 'missing' ? (
            <p className="warn">
              Manca la versione di riferimento. Verifica la cartella cloud e attendi la fine del
              trasferimento.
            </p>
          ) : (
            <>
              <div className="actions">
                <button
                  className="primary"
                  disabled={g.status === 'empty' || d.busy}
                  onClick={requestSync}
                >
                  {pending ? <CloudDownload /> : <RefreshCw />}
                  {pending
                    ? d.cloud
                      ? 'Scarica dal cloud'
                      : 'Ripristina da archivio'
                    : g.status === 'upload'
                      ? d.cloud
                        ? 'Salva sul cloud'
                        : 'Salva in locale'
                      : 'Sincronizza ora'}
                </button>
                <button
                  disabled={!g.local?.count || pending}
                  onClick={() =>
                    ask('checkpoint', 'Salva una versione', {
                      input: 'Nome della versione',
                      replace: false,
                      info: 'Conserva una copia dei progressi attuali nel profilo ' + g.slot + '.',
                    })
                  }
                >
                  <Save />
                  Crea versione
                </button>
              </div>
            </>
          )}
          <div className="pref">
            <div>
              <strong>Sincronizzazione automatica</strong>
              <small>
                Ogni minuto, a gioco chiuso · {cloud}.{' '}
                {d.paused
                  ? 'In pausa globale.'
                  : pending && !g.base
                    ? 'Conferma il primo download per iniziare.'
                    : ''}
              </small>
            </div>
            {g.install ? (
              <Toggle
                label="Sincronizzazione automatica"
                on={g.auto}
                change={(on) => call('auto', { gid, on })}
              />
            ) : (
              <button
                onClick={async () => {
                  const path = await pick('Cartella di installazione del gioco')
                  if (path) call('install', { gid, path })
                }}
              >
                Indica installazione
              </button>
            )}
          </div>
          <h3>Profili di salvataggio</h3>
          <div className="actions">
            {g.slots.map((slot) => (
              <button
                className={slot === g.slot ? 'selected' : ''}
                key={slot}
                disabled={problem || pending || slot === g.slot}
                onClick={() =>
                  ask('switch', 'Passa a ' + slot, {
                    value: slot,
                    info: 'I progressi del profilo attuale saranno salvati prima del cambio.',
                  })
                }
              >
                <Layers />
                {slot}
                {slot === g.slot && <Check />}
              </button>
            ))}
            <button
              disabled={problem || pending || !g.local?.count}
              onClick={() =>
                ask('create', 'Nuovo profilo', {
                  input: 'Nome del profilo',
                  replace: false,
                  info: 'Il nuovo profilo partirà dai file attuali. Potrai proseguire le partite separatamente.',
                })
              }
            >
              <Plus />
              Nuovo profilo
            </button>
          </div>
          <h3>Cronologia · {rows.length}</h3>
          <Versions
            rows={rows}
            restore={
              !problem &&
              ((r) =>
                ask('restore', 'Ripristina nel profilo ' + g.slot, {
                  value: r.id,
                  row: r,
                  source: r.source,
                  info: r.note,
                }))
            }
          />
          <footer>
            <button
              className="flat"
              onClick={async () => {
                if (await call('hide', { gid })) close()
              }}
            >
              <EyeOff />
              Nascondi e sospendi
            </button>
            <span className="grow" />
            <button onClick={close}>Chiudi</button>
          </footer>
        </>
      )}
    </Modal>
  )
}

function Prefs({ d, call, pick, connect }) {
  const [device, setDevice] = useState(d.device)
  return (
    <div className="settings">
      <h3>Cloud e sincronizzazione</h3>
      <section>
        <div className="pref">
          <div>
            <strong>{serviceName(d.cloud)}</strong>
            <small>
              {d.cloud?.email ||
                d.cloud?.path ||
                d.cloud?.url ||
                'Collega uno spazio cloud per condividere i progressi tra PC.'}
            </small>
          </div>
          <button onClick={connect}>
            <Cloud />
            {d.cloud ? 'Gestisci' : 'Collega cloud'}
          </button>
        </div>
        <div className="pref">
          <div>
            <strong>Controlli automatici</strong>
            <small>
              Solo per i giochi abilitati. Quando sono attivi, Kanga resta nell’area di notifica anche
              chiudendo la finestra.
            </small>
          </div>
          <Toggle
            label="Controlli automatici"
            on={!d.paused}
            change={(on) => call('prefs', { paused: !on })}
          />
        </div>
        <div className="pref">
          <div>
            <strong>Avvia Kanga Online Savegames con Windows</strong>
            <small>Avvia in background all’accesso.</small>
          </div>
          <Toggle
            label="Avvio automatico"
            on={d.startup}
            change={(startup) => call('prefs', { startup })}
          />
        </div>
      </section>
      <h3>Questo PC</h3>
      <section>
        <div className="pref">
          <div>
            <strong>Nome nella cronologia</strong>
            <small>Aiuta a riconoscere l’origine di ogni versione.</small>
          </div>
          <div className="actions">
            <input value={device} maxLength={50} onChange={(e) => setDevice(e.target.value)} />
            <button onClick={() => call('prefs', { device }, 'Nome aggiornato')}>Salva</button>
          </div>
        </div>
        <div className="pref">
          <div>
            <strong>Cartelle dei giochi</strong>
            <small>
              Steam, Epic, GOG, Xbox e installazioni Windows. Aggiungi una cartella con una sottocartella
              per ogni gioco.
            </small>
          </div>
          <button
            onClick={async () => {
              const path = await pick('Cartella contenente i giochi installati')
              if (path) call('extra', { path })
            }}
          >
            <FolderPlus />
            Aggiungi
          </button>
        </div>
        {d.extra.map((path) => (
          <div key={path} className="line">
            <p>{path}</p>
            <button className="flat" onClick={() => call('extra', { path, remove: true })}>
              Rimuovi
            </button>
          </div>
        ))}
        <div className="pref">
          <strong>Giochi nascosti · {d.hidden}</strong>
          <button disabled={!d.hidden} onClick={() => call('unhide')}>
            <RotateCcw />
            Mostra tutti
          </button>
        </div>
      </section>
      <p>
        Kanga Online Savegames 1.2 · Catalogo Ludusavi / PCGamingWiki. I salvataggi solo online, nel
        registro o in formati proprietari possono richiedere il servizio del gioco.
      </p>
      <button onClick={() => call('quit')}>
        <Power />
        Esci da Kanga Online Savegames
      </button>
    </div>
  )
}
const nav = [
  ['Libreria', LibraryBig],
  ['Conflitti', GitFork],
  ['Cronologia', History],
  ['Impostazioni', Settings],
]
const filters = ['Tutti i giochi', 'Con salvataggi', 'Collegati', 'Da configurare', 'Automatici']
function App() {
  const [d, update] = useState(null),
    [page, go] = useState(0),
    [q, search] = useState(''),
    [filter, select] = useState(0)
  const [modal, show] = useState(null),
    [list, layout] = useState(localStorage.view === 'list'),
    [toast, msg] = useState(null)
  const timer = useRef()
  function notify(text, error = false) {
    clearTimeout(timer.current)
    msg({ text, error })
    timer.current = setTimeout(() => msg(null), error ? 8500 : 3400)
  }
  async function call(op, args = {}, success) {
    try {
      const res = await api.call(op, args)
      if (res.data) update(res.data)
      if (res.error) {
        notify(res.error, true)
        return
      }
      if (success) notify(success)
      return res.data
    } catch (e) {
      notify(e.message, true)
    }
  }
  const pick = async (title) => (await api.call('pick', { title })).path
  useEffect(() => {
    call('state')
    const off = api.listen(update)
    const keys = (e) => {
      if (e.ctrlKey && e.key === 'f') {
        e.preventDefault()
        document.querySelector('.search input')?.focus()
      }
    }
    document.addEventListener('keydown', keys)
    return () => {
      off()
      document.removeEventListener('keydown', keys)
    }
  }, [])
  useEffect(() => {
    const target = document.querySelector('dialog .body')
    if (toast && target) {
      const pop = document.createElement('div')
      pop.className = 'toast inner ' + (toast.error ? 'bad' : '')
      pop.textContent = toast.text
      pop.onclick = () => msg(null)
      target.prepend(pop)
      return () => pop.remove()
    }
  }, [toast])
  if (!d) return null
  const conflicts = d.games.filter((g) => g.status === 'conflict')
  const matches = (g) => g.title.toLowerCase().includes(q.trim().toLowerCase())
  const priority = (g) =>
    g.status === 'conflict'
      ? 0
      : g.root
        ? 1
        : g.choices.length && g.cover
          ? 2
          : g.cover
            ? 3
            : g.choices.length
              ? 4
              : 5
  const games = (page === 1 ? conflicts : d.games)
    .filter(
      (g) => matches(g) && [true, g.choices.length || g.local?.count, g.root, !g.root, g.auto][filter],
    )
    .sort((a, b) => priority(a) - priority(b) || a.title.localeCompare(b.title, 'it'))
  const history = d.history.filter(matches)
  const current = d.games.find((g) => g.gid === modal?.gid)
  const connect = () => show({ type: 'connect' })
  const open = (gid) => {
    if (gid && !d.games.some((g) => g.gid === gid))
      return notify('Gioco nascosto. Mostralo dalle impostazioni.')
    show(gid ? { type: 'game', gid } : null)
  }
  const props = { call, pick, close: () => show(null) }
  const manual = () => call('all', {}, 'Controllo completato')
  const auto = d.games.filter((g) => g.auto).length
  const navBtn = (i) => {
    const [label, Icon] = nav[i]
    return (
      <button
        key={i}
        className={page === i ? 'active' : ''}
        onClick={() => {
          go(i)
          search('')
          select(0)
          document.querySelector('main').scrollTo(0, 0)
        }}
      >
        <Icon />
        {label}
        {i === 1 && !!conflicts.length && <b>{conflicts.length}</b>}
      </button>
    )
  }
  return (
    <>
      <div className="drag" />
      <aside>
        <div className="logo">
          <img src={pad} />
          <div>
            Kanga <span>Online Savegames</span>
          </div>
        </div>
        <nav>{[0, 1, 2].map(navBtn)}</nav>
        <div className="grow" />
        <button className="cloudbox" onClick={connect}>
          <span>
            {d.cloud ? <CloudCheck /> : <CloudOff />}
            {d.cloud ? serviceName(d.cloud) : 'Cloud scollegato'}
          </span>
          <small>
            {d.warning
              ? 'Verifica connessione'
              : d.cloud
                ? 'Verifica · ' + date(d.lastCheck).slice(-8)
                : 'Solo su questo PC'}
          </small>
        </button>
        <nav>{navBtn(3)}</nav>
        <div className="machine">
          <span>
            <Monitor />
            <i />
          </span>
          <div>
            <strong>{d.device}</strong>
            <small>Questo PC</small>
          </div>
        </div>
      </aside>
      <main>
        <div className="top">
          <h1>{nav[page][0]}</h1>
          {page === 0 && (
            <>
              <span className="count">{d.games.length}</span>
              <div className="grow" />
              <button disabled={d.busy} onClick={() => call('scan', {}, 'Scansione completata')}>
                {d.busy ? <LoaderCircle className="spin" /> : <ScanLine />}
                {d.busy ? 'Controllo…' : 'Scansiona PC'}
              </button>
              <button className="primary" onClick={() => show({ type: 'bind' })}>
                <Plus />
                Aggiungi gioco
              </button>
            </>
          )}
          {page === 1 && (
            <>
              <span className="count">{conflicts.length}</span>
              <div className="grow" />
              <button onClick={() => call('check')}>
                <RefreshCw />
                Verifica
              </button>
            </>
          )}
        </div>
        {(d.warning || d.partial) && (
          <div className="notice warn">
            <TriangleAlert />
            {d.warning || 'Scansione parziale. Controlla l’accesso al registro di Windows.'}
          </div>
        )}
        {page === 0 && (
          <div className="banner">
            <h2>
              {!d.cloud
                ? 'I tuoi salvataggi, ovunque'
                : d.paused
                  ? 'Sincronizzazione in pausa'
                  : conflicts.length
                    ? 'Salvataggi da confrontare'
                    : 'Cloud collegato'}
            </h2>
            <p>
              {!d.cloud
                ? 'Collega il cloud per riprendere la partita su ogni PC.'
                : conflicts.length
                  ? 'Scegli quale versione conservare per ciascuna partita.'
                  : auto + ' giochi in automatico · ' + serviceName(d.cloud)}
            </p>
            {!d.cloud ? (
              <div className="actions">
                <GoogleButton
                  disabled={d.busy}
                  onClick={() => {
                    show({ type: 'connect', direct: true })
                    if (d.project) call('googleLogin')
                  }}
                />
                <button className="other-cloud" onClick={connect}>
                  <Cloud />
                  Collega cloud
                </button>
              </div>
            ) : d.paused ? (
              <button onClick={() => call('prefs', { paused: false })}>
                <Play />
                Riprendi
              </button>
            ) : conflicts.length ? (
              <button
                onClick={() => {
                  go(1)
                  search('')
                  select(0)
                }}
              >
                Vedi conflitti
                <ArrowRight />
              </button>
            ) : (
              <button disabled={d.busy} onClick={manual}>
                <RefreshCw />
                {auto ? 'Sincronizza ora' : 'Verifica archivio'}
              </button>
            )}
          </div>
        )}
        {page === 1 && (
          <p>Le modifiche divergenti restano in attesa. Apri un gioco per confrontare le versioni.</p>
        )}
        {page < 3 && (
          <div className="toolbar">
            <div className="search">
              <Search />
              <input placeholder="Cerca gioco..." value={q} onChange={(e) => search(e.target.value)} />
              {q ? (
                <button className="icon" onClick={() => search('')}>
                  <X />
                </button>
              ) : (
                <kbd>Ctrl F</kbd>
              )}
            </div>
            {page === 0 && (
              <label className="filter">
                <SlidersHorizontal />
                <select
                  aria-label="Filtra giochi"
                  value={filter}
                  onChange={(e) => select(+e.target.value)}
                >
                  {filters.map((f, i) => (
                    <option key={i} value={i}>
                      {f}
                    </option>
                  ))}
                </select>
                <ChevronDown />
              </label>
            )}
            <div className="grow" />
            {page < 2 && (
              <div className="views">
                {[LayoutGrid, List].map((Icon, i) => (
                  <button
                    key={i}
                    title={i ? 'Elenco' : 'Griglia'}
                    className={list === !!i ? 'active' : ''}
                    onClick={() => {
                      layout(!!i)
                      localStorage.view = i ? 'list' : 'grid'
                    }}
                  >
                    <Icon />
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
        {page < 2 &&
          (games.length ? (
            <div className={list ? 'list' : 'grid'}>
              {games.map((g) => (
                <Game key={g.gid} g={g} open={() => open(g.gid)} />
              ))}
            </div>
          ) : (
            <div className="empty">
              {d.busy ? <LoaderCircle className="spin" /> : page === 1 ? <ShieldCheck /> : <Gamepad2 />}
              <h2>
                {d.busy
                  ? 'Scansione in corso…'
                  : q || filter
                    ? 'Nessun risultato'
                    : page === 1
                      ? 'Nessun conflitto'
                      : 'Nessun gioco rilevato'}
              </h2>
              {!d.busy && !q && !filter && page === 0 && (
                <p>Aggiungi un gioco oppure indica una libreria dalle impostazioni.</p>
              )}
            </div>
          ))}
        {page === 2 && <Versions rows={history} open={open} />}
        {page === 3 && <Prefs {...{ d, call, pick, connect }} />}
      </main>
      {modal?.type === 'connect' && <Connect {...props} d={d} direct={modal.direct} />}
      {(modal?.type === 'bind' || (modal?.type === 'game' && current && !current.root)) && (
        <Bind {...props} g={current} done={(gid) => show(gid ? { type: 'game', gid } : null)} />
      )}
      {modal?.type === 'game' && current?.root && (
        <Detail {...props} g={current} d={d} bind={() => show({ type: 'bind', gid: current.gid })} />
      )}
      {toast && !modal && (
        <button className={'toast ' + (toast.error ? 'bad' : '')} onClick={() => msg(null)}>
          {toast.text}
          <X />
        </button>
      )}
      {d.busy && <div className="progress" />}
    </>
  )
}
createRoot(document.getElementById('root')).render(<App />)
