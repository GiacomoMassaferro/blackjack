# Piano d'Azione — Blackjack Multiplayer con Socket.io

> **Stato:** Approvato e implementato  
> **Branch:** `test-multiplayer`  
> **Obiettivo:** Evolvere l'attuale architettura Socket.io (1-a-1) in un multiplayer reale a stanze condivise, mantenendo la logica di base del progetto, con commenti su ogni funzione e sabot da 6 mazzi persistente tra le mani.

---

## 1. Requisiti Confermati

- **Multiplayer reale via Socket.io:** più giocatori si collegano allo stesso tavolo e giocano insieme contro un banco condiviso.
- **Stanze automatiche da 4 giocatori (`MAX_GIOCATORI = 4`):** quando una stanza raggiunge 4 giocatori, il 5° giocatore apre automaticamente una nuova stanza (es. `stanza-1`, `stanza-2`, ...).
- **Sabot da 6 mazzi (`NUMERO_MAZZI = 6`, 312 carte):** il sabot **non** viene azzerato ad ogni mano, ma continua a scalare tra una mano e l'altra e viene rigenerato/rimescolato solo quando le carte terminano (per ora).
- **Conservazione della logica di base e dell'architettura:** restano invariati Express + HTTP + Socket.io lato server, React + Vite + `socket.io-client` lato client, e le utility condivise in `src/utility/`.
- **Commentazione completa:** ogni funzione (esistente, modificata o nuova) sarà documentata con commenti in italiano (scopo, parametri, valore di ritorno/effetti).
- **Sicurezza anti-cheat:** tutte le carte dei giocatori nella stanza sono visibili al tavolo; la prima carta del banco resta coperta (`🂠` / punteggio `"?"`) finché non si arriva al turno del banco / fine mano; l'array del mazzo non viene mai inviato al client.

> **Nota di allineamento con `suggerimenti/multiplayer/`:** le guide presenti nel repository sono seguite integralmente (tavolo condiviso, sedie, macchina dei turni, UI multi-postazione), adeguando il limite massimo da 3 (esempio nella guida) a **4 giocatori per stanza** con **gestione multi-stanza**.

---

## 2. Analisi dello Stato Attuale

| File | Stato attuale | Intervento previsto |
| :--- | :--- | :--- |
| `src/utility/nuovoMazzo.js` | Genera e mescola 1 mazzo da 52 carte (Fisher-Yates). | Parametrizzare `nuovoMazzo(numeroMazzi = 6)` mantenendo Fisher-Yates e commentare la funzione. |
| `src/utility/calcolaPunteggio.js` | Calcola il punteggio gestendo correttamente gli assi (11/1). | Mantenere la logica invariata e aggiungere commenti alla funzione. |
| `src/utility/statiGioco.js` | Esporta `STATO_GIOCO` e `messaggiEsito` per singolo giocatore. | Mantenere le costanti esistenti; aggiungere stati utili al multiplayer (`STAI`, `ATTESA_PROSSIMA_MANO`) e `FASE_TAVOLO` (`ATTESA_GIOCATORI`, `IN_GIOCO`, `TURNO_BANCO`, `FINE_MANO`). |
| `server/server.js` | Usa `const partite = new Map()` indicizzata per `socket.id` (una partita isolata per client). | Passare a `const stanze = new Map()` + `socket.join(stanzaId)`, gestione multi-stanza (max 4 giocatori), sabot da 6 mazzi persistente, macchina dei turni, gestione disconnessioni, commenti su tutte le funzioni. |
| `server/package.json` | Nessuno script `start`. | Aggiungere `"start": "node server.js"` (facoltativo, comodo per avvio rapido). |
| `src/App.jsx` | Gestisce una sola mano giocatore, invia `partita:inizia` al mount, contiene import inutilizzati. | Rimuovere import inutilizzati, non avviare automaticamente la mano al mount, gestire `socket.id`, stanza corrente, griglia giocatori, turni, pulsanti abilitati solo al proprio turno, commentare tutte le funzioni. |
| `src/components/hand.jsx` | Funzione `VisualizzaMano(mano, nascondiPrimaCarta)` con import `useState` inutilizzato. | Rimuovere import inutilizzato, mantenere la logica di base (la key `${carta.card}-${index}` è già sicura anche con carte duplicate su 6 mazzi), aggiungere commenti. |
| `src/App.css` | Stile tavolo verde da casinò per singolo giocatore. | Mantenere il tema attuale e aggiungere stili per badge stanza/sabot, griglia postazioni (fino a 4 sedie), evidenziazione `TU`, indicatore turno attivo (`postazione-attiva`), badge stato/esito per ogni sedia e responsive. |

---

## 3. Architettura e Struttura Dati

### 3.1 Oggetto `stanza` sul server

```js
{
  id: "stanza-1",
  numero: 1,
  deck: [],                          // Sabot condiviso da 6 mazzi (312 carte)
  mazziInGioco: 6,
  dealerHand: [],                    // Mano condivisa del banco
  giocatori: [
    {
      id: "socket.id",
      posto: 1,                      // Numero sedia (1..4)
      nome: "Giocatore 1",
      playerHand: [],
      punteggio: 0,
      stato: STATO_GIOCO.IN_CORSO    // o STAI, PLAYER_SBALLATO, BLACKJACK, VITTORIA, SCONFITTA, PAREGGIO, ATTESA_PROSSIMA_MANO
    }
  ],
  indiceTurno: -1,                   // Indice in giocatori[] del giocatore di turno (-1 se nessun turno attivo)
  faseTavolo: FASE_TAVOLO.ATTESA_GIOCATORI,
  avvisoTavolo: null                 // Eventuale messaggio informativo (es. "Sabot rimescolato: 6 nuovi mazzi")
}
```

### 3.2 Gestione Stanze (max 4 giocatori)

- **`stanze = new Map()`**: mappa `stanzaId -> stanza`.
- **`socketAStanza = new Map()`**: mappa `socket.id -> stanzaId` per ricerca immediata su azioni e disconnessione.
- **Alla connessione (`connection`):**
  1. Cerca la prima stanza esistente con `stanza.giocatori.length < MAX_GIOCATORI` (4).
  2. Se non esiste alcuna stanza disponibile, crea una nuova stanza (`stanza-1`, `stanza-2`, ...) con un nuovo sabot da 6 mazzi mescolato.
  3. Assegna la prima sedia libera (`posto` da `1` a `4`) e il nome `Giocatore {posto}`.
  4. Se la mano della stanza è già `IN_GIOCO`, il nuovo arrivato entra con stato `ATTESA_PROSSIMA_MANO` (non altera il turno corrente e parteciperà automaticamente dalla mano successiva).
  5. Esegue `socket.join(stanza.id)` e trasmette lo stato aggiornato a tutta la stanza con `io.to(stanza.id).emit('tavolo:aggiornato', payload)`.
- **Alla disconnessione (`disconnect`):**
  1. Rimuove il giocatore dall'array `stanza.giocatori` e da `socketAStanza`.
  2. Se la stanza resta vuota (`giocatori.length === 0`), elimina la stanza da `stanze` per evitare memory leak.
  3. Se la mano era `IN_GIOCO`, riallinea `indiceTurno`:
     - se si è disconnesso un giocatore **prima** di `indiceTurno`, decrementa `indiceTurno`;
     - se si è disconnesso **proprio** il giocatore di turno, cerca il prossimo giocatore in `IN_CORSO` partendo dall'indice attuale (oppure passa al turno del banco se non ne restano).
  4. Aggiorna tutti i giocatori rimasti nella stanza.

### 3.3 Sabot da 6 Mazzi (persistente tra le mani)

- `pescaCarta(stanza)`: estrae una carta con `stanza.deck.pop()`. Se `stanza.deck.length === 0`, rigenera automaticamente un nuovo sabot da 6 mazzi con `nuovoMazzo(NUMERO_MAZZI)` e imposta un `avvisoTavolo` informativo per la stanza.
- All'avvio di una nuova mano (`partita:inizia`), **non** si rigenera il mazzo: si continua a pescare dal sabot residuo. Se le carte rimanenti sono `0` (o esaurite durante la distribuzione), `pescaCarta(stanza)` rigenera il sabot da 6 mazzi solo in quel momento.

### 3.4 Macchina dei Turni ed Eventi Socket.io

| Evento | Direzione | Descrizione |
| :--- | :--- | :--- |
| `tavolo:aggiornato` | Server → Stanza | Stato completo e filtrato del tavolo (`stanzaId`, `maxGiocatori`, `giocatori`, `carteBanco`, `punteggioBanco`, `indiceTurno`, `faseTavolo`, `numeroCarteMazzo`, `totaleCarteSabot`, `avvisoTavolo`). |
| `partita:inizia` | Client → Server | Valido solo se `faseTavolo` è `ATTESA_GIOCATORI` o `FINE_MANO` e c'è almeno 1 giocatore. Distribuisce 2 carte a ogni giocatore seduto e 2 al banco, gestisce Blackjack naturali, imposta `indiceTurno` sul primo giocatore `IN_CORSO` (o chiude subito se nessuno deve giocare). |
| `giocatore:chiama` | Client → Server | Valido solo se `faseTavolo === IN_GIOCO` e `giocatori[indiceTurno]?.id === socket.id` e `stato === IN_CORSO`. Pesca una carta; se `punteggio > 21`, marca `PLAYER_SBALLATO` e avanza il turno. |
| `giocatore:sta` | Client → Server | Valido con lo stesso controllo di turno. Marca `STAI` e avanza il turno. |

- **Turno del banco (`eseguiTurnoBanco`):** scatta quando nessun giocatore ha più stato `IN_CORSO`. Se almeno un giocatore ha stato `STAI`, il banco pesca finché `punteggioDealer < 17`. Poi calcola l'esito individuale per ogni sedia (`VITTORIA`, `SCONFITTA`, `PAREGGIO`), lasciando invariati `PLAYER_SBALLATO`, `BLACKJACK` e `ATTESA_PROSSIMA_MANO`, e passa a `FINE_MANO`.

---

## 4. Piano d'Azione (Fasi Operative)

1. **Fase 1 — Utility Condivise (`src/utility/`)**
   - Aggiornare `nuovoMazzo.js` per accettare `numeroMazzi = 6` e generare 312 carte mescolate con Fisher-Yates.
   - Aggiornare `statiGioco.js` aggiungendo `STAI`, `ATTESA_PROSSIMA_MANO` e `FASE_TAVOLO`, preservando tutti gli stati e messaggi esistenti.
   - Commentare ogni funzione in `nuovoMazzo.js` e `calcolaPunteggio.js`.
2. **Fase 2 — Server Multiplayer a Stanze (`server/server.js`)**
   - Sostituire `partite` con `stanze` (max 4 giocatori per stanza) e `socketAStanza`.
   - Implementare e commentare le funzioni helper:
     - `creaStanza()`
     - `trovaOCreaStanzaDisponibile()`
     - `assegnaPostoLibero(stanza)`
     - `pescaCarta(stanza)`
     - `inviaStatoTavolo(stanza)` (filtro anti-cheat + `io.to(stanza.id).emit`)
     - `avanzaTurno(stanza)`
     - `eseguiTurnoBanco(stanza)`
     - `avviaMano(stanza)`
     - `rimuoviGiocatore(socketId)`
   - Collegare gli eventi `connection`, `disconnect`, `partita:inizia`, `giocatore:chiama`, `giocatore:sta`.
   - Aggiungere lo script `"start": "node server.js"` in `server/package.json`.
3. **Fase 3 — Client React Multi-Postazione (`src/App.jsx`, `src/components/hand.jsx`)**
   - Mantenere la connessione Socket.io fuori dal componente `App()`.
   - Ascoltare `connect`, `disconnect` e `tavolo:aggiornato` con cleanup corretto.
   - Rimuovere il `socket.emit('partita:inizia')` automatico al mount e gli import inutilizzati.
   - Mostrare: stanza e conteggio giocatori (`X/4`), contatore sabot (`X/312`, 6 mazzi), area banco, griglia giocatori (`.map()`) con badge `TU`, evidenziazione turno attivo e stato/esito individuale.
   - Abilitare `Chiama Carta` e `Stai` **solo** se `faseTavolo === IN_GIOCO` e tocca al proprio `socket.id`; mostrare `Distribuisci Carte` / `Nuova Mano` solo in `ATTESA_GIOCATORI` o `FINE_MANO`.
   - Commentare ogni funzione in `App.jsx` e `hand.jsx`.
4. **Fase 4 — Stili Tavolo Multiplayer (`src/App.css`)**
   - Aggiungere stili coerenti con il tema casinò attuale per info stanza, postazioni fino a 4 giocatori, bordo distintivo `TU`, glow turno attivo, badge stato/esito, avviso rimescolamento sabot e adattamento mobile.
5. **Fase 5 — Verifica e Documentazione Finale**
   - Verificare `pnpm run lint` e `pnpm run build` sul client.
   - Verificare avvio server (`node server/server.js`) e sintassi.
   - Simulare/testare:
     - 1 giocatore: distribuzione, chiama, stai, blackjack, sballo, nuova mano con sabot che scala da 312.
     - 2–4 giocatori nella stessa stanza: sincronizzazione visiva, controllo turni lato server (azione fuori turno ignorata), esiti individuali contro il banco, ingresso a metà mano, disconnessione del giocatore di turno.
     - 5° giocatore: creazione automatica di `stanza-2` isolata da `stanza-1`.
     - Esaurimento sabot da 6 mazzi: rigenerazione automatica solo alla fine delle carte.
   - Aggiornare il Changelog in questo file `plan.md`.

---

## 5. Punti da Confermare Prima di Procedere (Opzionali)

1. **Rimescolamento del sabot da 6 mazzi:** va bene rigenerare il sabot da 312 carte esattamente quando `deck.length === 0` durante una pesca (garantendo che nessuna mano resti bloccata senza carte), senza azzerarlo a ogni nuova mano?
2. **Ingresso a metà mano (es. 3° giocatore arriva mentre 1 e 2 stanno giocando):** va bene inserirlo subito nella stanza come `ATTESA_PROSSIMA_MANO` e farlo giocare automaticamente dalla mano successiva?
3. **Avvio della mano:** va bene usare il pulsante manuale `"Distribuisci Carte"` / `"Nuova Mano"` utilizzabile dai giocatori seduti quando il tavolo è in `ATTESA_GIOCATORI` o `FINE_MANO`?
4. **Raggiungimento di 21 dopo "Chiama Carta":** preferisci lasciare che il giocatore clicchi manualmente `"Stai"` (logica attuale) o farlo fermare automaticamente? *(Nel piano è previsto il comportamento attuale manuale.)*

---

## 6. Changelog

### [0.2.3] - 2026-12-21
- **Numerazione stanze riutilizzabile:** sostituita la variabile progressiva `contatoreStanze` con `trovaNumeroStanzaLibero()` in `server/server.js`. Quando una stanza viene eliminata perché vuota (es. refresh della pagina), la successiva riutilizza il numero più basso libero (tornando a `Stanza #1`).

### [0.2.2] - 2026-12-21
- **Supporto multiplayer in rete locale (LAN / `--host`):**
  - Configurato `vite.config.js` con `server.host: true` e proxy `/socket.io` (HTTP + WebSocket) verso `http://127.0.0.1:3001` (anche su `preview`), così gli altri dispositivi in rete devono raggiungere solo la porta `5173`.
  - Aggiornato `src/App.jsx` per usare `io()` sulla stessa origine invece dell'URL cablato `http://localhost:3001`.
  - Aggiornato `server/server.js` con CORS dinamico (`origin: true`) e ascolto locale standard (raggiunto dalla LAN tramite proxy Vite, evitando blocchi `EACCES` su `0.0.0.0` su Windows).
  - Aggiornato `scripts/dev.mjs` per inoltrare a Vite eventuali argomenti CLI extra passati a `pnpm dev -- ...`.

### [0.2.1] - 2026-12-21
- **Avvio unificato con `pnpm dev`:** aggiunto [scripts/dev.mjs](scripts/dev.mjs) (zero dipendenze esterne, funzioni commentate in italiano) per avviare insieme il server Socket.io (`server/server.js`) e il client Vite (`vite`) con log prefissati `[SERVER]` / `[CLIENT]` e chiusura pulita di entrambi con `Ctrl+C`.
- Aggiornato `package.json` con gli script `dev`, `dev:client` e `dev:server`.

### [0.2.0] - 2026-12-21
- **Utility condivise (`src/utility/`):**
  - `nuovoMazzo.js`: esteso a `nuovoMazzo(numeroMazzi = 6)` (sabot da 312 carte con algoritmo Fisher-Yates invariato) e aggiunta documentazione in italiano.
  - `calcolaPunteggio.js`: mantenuta logica esistente e aggiunta documentazione in italiano.
  - `statiGioco.js`: aggiunti `STATO_GIOCO.STAI`, `STATO_GIOCO.ATTESA_PROSSIMA_MANO`, `FASE_TAVOLO` ed `etichetteStato`, preservando tutte le costanti e i messaggi esistenti.
- **Server multiplayer (`server/server.js`, `server/package.json`):**
  - Sostituita la gestione 1-a-1 (`partite`) con architettura multi-stanza (`stanze` e `socketAStanza`) tramite Socket.io rooms.
  - Limite `MAX_GIOCATORI = 4`: dal 5° giocatore viene creata automaticamente una nuova stanza isolata (`stanza-2`, ecc.).
  - Introdotto sabot persistente da 6 mazzi (`NUMERO_MAZZI = 6`, 312 carte): non si azzera tra le mani ma solo quando le carte terminano, con avviso al tavolo (`avvisoTavolo`).
  - Implementata macchina dei turni rigorosa lato server, filtro anti-cheat sulla carta coperta del banco, ingresso a metà mano in `ATTESA_PROSSIMA_MANO`, gestione disconnessioni con riallineamento turno ed eliminazione stanze vuote.
  - Commentate in italiano tutte le funzioni e aggiunto lo script `"start": "node server.js"` in `server/package.json`.
- **Client React e stili (`src/App.jsx`, `src/components/hand.jsx`, `src/App.css`):**
  - Rimosso l'avvio automatico di `partita:inizia` al mount e ripuliti gli import inutilizzati.
  - Aggiunta UI multi-postazione (fino a 4 sedie), badge stanza/sabot/connessione, etichetta `TU`, indicatore di turno attivo animato e banner esito/stato per singola postazione.
  - Abilitati i pulsanti `Chiama Carta` e `Stai` solo durante il proprio turno effettivo; aggiunto pulsante `Distribuisci Carte` / `Nuova Mano`.
  - Commentate in italiano tutte le funzioni in `App.jsx` e `hand.jsx`.
  - Installato `socket.io-client` (`4.8.4`) già dichiarato in `package.json` tramite `pnpm install` dal lockfile.
- **Verifiche eseguite:**
  - `node --check server/server.js`: superato.
  - `oxlint`: 0 warning, 0 errori su 8 file.
  - `vite build`: compilazione completata correttamente.
  - Test di integrazione Socket.io multi-client (5 client): creazione stanze 4+1, anti-cheat carta banco, blocco azioni fuori turno, disconnessione giocatore di turno, ingresso a metà mano, persistenza sabot tra mani (`301 -> 291`) e rimescolamento automatico a esaurimento (mano 56, `0 -> 306`).

### [0.1.0] - 2026-12-21
- **Pianificazione iniziale:** creato `plan.md` dopo l'analisi dell'intero repository (`src/`, `server/`, `suggerimenti/multiplayer/`).
- Definita architettura multi-stanza Socket.io (max 4 giocatori per stanza, creazione automatica nuova stanza al 5° giocatore).
- Definita gestione sabot da 6 mazzi (312 carte) persistente tra le mani fino ad esaurimento.
- Definito piano di commentazione per tutte le funzioni e strategia di verifica.
- *In attesa di approvazione prima di modificare il codice sorgente.*
