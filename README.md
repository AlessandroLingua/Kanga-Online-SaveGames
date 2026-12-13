# Kanga Online Savegames

Applicazione desktop per Windows x64, in italiano. Rileva le librerie, conserva versioni dei salvataggi e sincronizza i profili tra PC. Il programma funziona anche come archivio locale senza account.

## Primo avvio

1. Esegui `release/Kanga-Online-Savegames-Setup.exe` su ogni PC, oppure avvia `release/win-unpacked/Kanga Online Savegames.exe` mantenendo il contenuto della cartella. L'eseguibile è privo di firma digitale.
2. In **Impostazioni**, assegna un nome riconoscibile a ogni PC. Se desideri i controlli in background dall'accesso a Windows, abilita l'avvio automatico.
3. Premi **Accedi con Google** per collegare Google Drive direttamente, seguendo la procedura qui sotto. Non occorre installare Drive per computer. In alternativa scegli **Collega cloud** per una cartella già sincronizzata dal client OneDrive, Dropbox o Google Drive, oppure un server WebDAV HTTPS con autenticazione Basic e password per applicazioni. Per Nextcloud usa l'URL WebDAV personale completo.
4. Su tutti i PC scegli lo stesso spazio privato. Per la sola modalità cartella sincronizzata, Kanga crea una sottocartella `Kanga-v1`. Se sul secondo PC esiste già, scegli la **cartella che la contiene**. Tieni i file disponibili offline e attendi la fine del trasferimento del client prima di cambiare PC. Una cartella normale resta locale. In questa modalità Kanga non può confermare che il client abbia completato il caricamento su Internet.
5. Sul primo PC chiudi il gioco, apri la scheda nella **Libreria**, verifica il percorso e collega la cartella. Usa **Salva sul cloud**. Abilita la sincronizzazione automatica per il gioco.
6. Sul secondo PC collega la cartella dei salvataggi dello stesso gioco. Se è vuota, conferma il primo download. Se contiene progressi differenti, scegli la copia desiderata in **Conflitti**. Abilita l'automatismo anche qui. Controlla lo stato prima di avviare il gioco.

Se cambi archivio, l'automatismo viene sospeso per tutti i giochi. Le vecchie versioni dell'archivio locale sono ancora accessibili dalla cronologia. Per recuperare versioni da un altro cloud ricollegalo.

## Google Drive senza client desktop

Se il client è già configurato sul tuo PC, premi **Accedi con Google** e autorizza nel browser. Per preparare un secondo PC, apri **Gestisci cloud → Google Drive → Altro PC → Esporta JSON**. Se non hai ancora eseguito l’accesso, il percorso parte da **Collega cloud**. Il file esportato è in chiaro e contiene le credenziali del client desktop, senza le autorizzazioni personali dell’utente. Conservalo in una posizione privata. Sul nuovo PC scegli **Accedi con Google → Importa JSON**. La versione 1.2 conserva i dati delle versioni precedenti in `%APPDATA%\Kanga`.

Questa versione usa un client OAuth personale. La prima configurazione si fa una volta sola per il progetto, poi si importa lo stesso JSON su ciascun PC. Non occorre inserire una password Google in Kanga. I pulsanti della guida aprono il browser predefinito.

1. In **Accedi con Google → Progetto** crea un [progetto Google Cloud](https://console.cloud.google.com/projectcreate) chiamato Kanga Online Savegames. Assicurati di averlo selezionato nella console per tutti i passaggi successivi.
2. Nella pagina [Google Drive API](https://console.cloud.google.com/apis/library/drive.googleapis.com) premi **Abilita**.
3. Configura [Google Auth Platform](https://console.cloud.google.com/auth/branding) con nome app, email di supporto e contatto. Per un account personale scegli il pubblico esterno. Nella sezione [Pubblico](https://console.cloud.google.com/auth/audience) inserisci l'account tra gli utenti di prova. In [Accesso ai dati](https://console.cloud.google.com/auth/scopes) scegli il solo ambito `https://www.googleapis.com/auth/drive.file`. Con un progetto esterno in test [Google fa scadere il token dopo 7 giorni](https://developers.google.com/identity/protocols/oauth2#expiration). Usa **Gestisci cloud → Accedi con Google** per rinnovarlo.
4. [Crea un client OAuth](https://console.cloud.google.com/auth/clients/create) di tipo **App desktop**. Scarica subito il file JSON, conservalo in privato e in Kanga seleziona **Importa JSON**. Non caricarlo in Git, nella cartella dei salvataggi o in chat. Un file di tipo Web o account di servizio non è compatibile.
5. Premi **Accedi con Google** e autorizza nel browser. Su un altro PC premi **Importa JSON** al primo passaggio e usa lo stesso file e account. Verifica di riconoscere il progetto e l'account prima di concedere l'accesso. [Guida ufficiale di Google](https://developers.google.com/workspace/drive/api/quickstart/nodejs).

Kanga crea su Il mio Drive la cartella privata **Kanga Online Savegames**. Per aprirla usa **Gestisci cloud → Apri Drive**. Evita di condividere, spostare o modificare i file dell'archivio. Una cartella omonima creata a mano o tramite Drive per computer non è l'archivio diretto. Il [permesso drive.file](https://developers.google.com/workspace/drive/api/guides/api-specific-auth) limita l'accesso ai file creati o autorizzati per l'app.

**Salva tutto su Drive** trasferisce i salvataggi dei giochi collegati e visibili, inclusi i profili e le versioni dell'archivio locale. Le copie di sicurezza di recupero restano sul PC. Il comando evita download e sovrascritture locali. Chiudi i giochi prima di iniziare. I conflitti richiedono una scelta. Per i trasferimenti successivi abilita la sincronizzazione automatica per ogni gioco su entrambi i PC.

Il flusso [OAuth per desktop](https://developers.google.com/identity/protocols/oauth2/native-app) utilizza PKCE, una porta temporanea su 127.0.0.1 e il browser di sistema. Client e token di rinnovo vengono protetti da Electron safeStorage su Windows. **Scollega** rimuove il token dal PC lasciando i file online e il client configurato. Per revocare l'autorizzazione su tutti i PC usa le [connessioni del tuo Account Google](https://myaccount.google.com/connections).

## Rilevamento e limiti

Kanga legge i manifest di Steam ed Epic Games, le voci di GOG e le installazioni registrate in Windows. Cerca inoltre nelle cartelle comuni di Xbox, EA, Riot, Ubisoft e altre librerie sui dischi locali. Usa le copertine già nella cache di Steam. Puoi indicare altre librerie in **Impostazioni** e nascondere le corrispondenze errate.

Il catalogo incluso deriva dal [manifest Ludusavi](https://github.com/mtkennerly/ludusavi-manifest), basato anche su PCGamingWiki. Solo le voci con percorsi di salvataggio Windows sono usate per i suggerimenti. La presenza di una cartella non garantisce che contenga la partita giusta. Se mancano suggerimenti, prova a salvare dal gioco e ripetere la scansione. Per un gioco assente usa **Aggiungi gioco** con lo stesso nome su ciascun PC. La scansione non legge salvataggi nel registro di Windows e non può trasferire progressi conservati esclusivamente dai server di un gioco. Alcuni giochi legano le partite all'account, alla versione o alla piattaforma.

**Scegli una cartella dedicata esclusivamente ai salvataggi.** Vengono copiati tutti i file e le sottocartelle con file. Al ripristino viene sostituita la cartella intera. Le sottocartelle vuote, autorizzazioni e flussi NTFS aggiuntivi non sono conservati. Evita la cartella di installazione, Documenti, percorsi generici o già gestiti da un altro sistema di sincronizzazione. Se un gioco usa più percorsi disgiunti, registra separatamente quelli aggiuntivi con nomi distinti. Sono esclusi i collegamenti e vari formati eseguibili. Il limite è 512 MiB per file, 20.000 file per cartella e 16 MiB per indice versione.

## Partite, cronologia e conflitti

- Un **profilo** contiene l'intera cartella, compresi gli slot interni al gioco. Un nuovo profilo duplica quello attivo e permette di giocare una partita indipendente. Il cambio salva i progressi correnti prima di caricare l'altro profilo. Seleziona lo stesso profilo sui PC dove vuoi continuare quella partita.
- **Crea versione** aggiunge un punto di ripristino con nome. La cronologia mostra PC, orario di modifica dell'ultimo file, ora di archiviazione, profilo, dimensione, numero di file, impronta e versioni precedenti. Gli orari sono mostrati nel fuso del PC. Un file di configurazione aggiornato può influenzare la data.
- La decisione automatica usa SHA-256 e la discendenza delle versioni. Se entrambe le parti sono cambiate, esistono più versioni parallele o manca una base comune con dati diversi, serve una scelta. Nessuna fusione dei file binari. Una cartella locale svuotata non elimina i dati archiviati.
- Un ripristino prepara e verifica i dati prima dello scambio, con copia di sicurezza locale per i file esistenti. Se resta un conflitto per pubblicazioni simultanee, apri di nuovo il confronto.
- Il controllo automatico avviene all'avvio e ogni minuto per i giochi abilitati. Rimanda le modifiche locali degli ultimi 20 secondi e controlla i processi nella cartella di installazione. Il rilevamento dei processi è indicativo. Chiudi sempre il gioco prima di cambiare PC o profilo e attendi la sincronizzazione. In caso di connessione assente i file locali restano disponibili e il controllo riprova al ciclo successivo.
- Con l'automatismo abilitato la chiusura della finestra lascia Kanga nell'area di notifica. Per terminare usa **Esci da Kanga Online Savegames**.

## Dati e riservatezza

Impostazioni, archivio locale e copie di recupero risiedono nella directory utente di Electron sotto `%APPDATA%`. Le password WebDAV sono protette con Electron safeStorage su Windows. Gli archivi contengono file gzip identificati da hash e indici JSON immutabili con percorsi relativi e nomi dei dispositivi. Le versioni condividono i file invariati. La cronologia non ha scadenza automatica. Monitora lo spazio disponibile. Usa uno spazio privato e fidato, senza accesso di scrittura di terzi. Gli hash rilevano danni, non autenticano l'autore. Kanga non applica cifratura end-to-end. Tieni anche una copia separata dei progressi importanti.

## Sviluppo

Usa Windows x64, Node.js 24 o 26 e npm.

```powershell
npm ci
npm test
npm run smoke
npm start
npm run release
```

Il test di interfaccia avvia Electron con dati isolati, effettua la scansione in lettura e prova i trasferimenti in una directory temporanea. I test simulano due dispositivi e le risposte di WebDAV, OAuth e Google Drive. Il callback locale OAuth viene esercitato tramite HTTP reale, senza inviare dati a Google. Per verificare anche la build eseguire `node tools/smoke.cjs (Resolve-Path '.\release\win-unpacked\Kanga Online Savegames.exe').Path`.

`npm run catalog` rigenera il catalogo compresso scaricando il manifest. `node tools/art.cjs` rigenera icona e paesaggio. La build normale usa i file inclusi. Licenze in `LICENSE`, `data/LICENSE.txt` e `THIRD_PARTY.txt`.
