# Blackjack Multiplayer

Applicazione web di **Blackjack multiplayer** in tempo reale, con stanze condivise fino a 4 giocatori, sabot persistente da 6 mazzi e logica di gioco validata interamente lato server.

- **Server:** Node.js + Express + Socket.io (`server/server.js`, porta `3001`)
- **Client:** React + Vite + `socket.io-client` (`src/App.jsx`, porta `5173`)
- **Utility condivise:** `src/utility/` (punteggio, regole mano, creazione mazzo, stati di gioco)
- **Piano e roadmap:** [`plan.md`](plan.md)

## Funzionalità

- **Stanze multiple automatiche:** ogni stanza ospita al massimo 4 giocatori; al quarto occupato se ne crea una nuova, i posti liberi e i numeri di stanza vengono riutilizzati e le stanze vuote sono rimosse subito.
- **Sabot condiviso da 6 mazzi (312 carte):** non viene azzerato a ogni mano; si rimescola solo quando si esaurisce, con avviso al tavolo.
- **Turni e mani gestiti lato server:** ogni mossa è validata sul server; il mazzo non viene mai inviato ai client e la prima carta del banco resta coperta (`🂠`, punteggio `"?"`) fino alla fine della mano.
- **Split e Double:** Split su coppie di **stesso rango** (`10/10`, `J/J`, `Q/Q`, `K/K`, `A/A`, re-split illimitato), gestione di più mani per giocatore con verdetto individuale, Double (`2×`) anche dopo Split (DAS).
- **Nickname personalizzato** salvato in `localStorage` e riapplicato a ogni connessione.
- **Interfaccia responsive** con griglia fino a 4 postazioni, evidenziazione del turno attivo, badge `TU`, `SPLIT`, `2×` e contatore carte del sabot.

## Anteprima

> Screenshot catturati in sviluppo locale con `pnpm dev -- --test-events` (4 giocatori collegati) per mostrare facilmente il flusso di Split e fine mano. Senza `--test-events` il pulsante **Test Doppia** non viene mostrato.

### Tavolo iniziale (4/4 giocatori)

![Tavolo iniziale con 4 giocatori connessi](docs/screenshots/tavolo-iniziale.png)

### Partita in corso con Split (2ª carta differita su Mano 2)

![Partita in corso con Split attivo e seconda carta differita](docs/screenshots/partita-in-corso-split.png)

### Fine mano (carta del banco svelata e verdetti individuali)

![Fine mano con punteggio del banco visibile ed esiti per ogni mano](docs/screenshots/fine-mano.png)

## Regole implementate

- **Punteggio:** Asso vale 11 o 1 (si adatta automaticamente per evitare lo sballo); figure e `10` valgono 10.
- **Blackjack naturale:** solo 2 carte iniziali non provenienti da Split (`3:2` nel calcolo del verdetto, senza puntate/saldo). Un `21` ottenuto dopo Chiama, Double o Split è un **21 normale**, mai un Blackjack naturale.
- **Auto-stand a 21:** appena una mano raggiunge esattamente `21` (per Chiama, Double, o 2ª carta automatica dopo Split) passa automaticamente a `STAI` e il turno avanza, senza possibilità di pescare ancora.
- **Confronto con il banco:** il banco pesca fino a 17 o oltre e ogni mano `STAI` viene confrontata individualmente. Il **Blackjack naturale del banco batte qualsiasi 21 non naturale** alla fine dei turni, ma **non chiude la mano in anticipo**: la partita resta sempre giocabile fino al confronto finale.
- **Assicurazione:** rimossa (non esiste ancora un sistema di puntate/saldo né pagamento `2:1`). La reintroduzione è prevista solo insieme all'economia di gioco, come descritta in `plan.md` (Fase 11).

## Requisiti

- **Node.js** `>= 20` (sviluppato su Node `24`)
- **pnpm** `>= 11` (oppure `npm`, adattando i comandi)
- Due dipendenze installate separatamente: `pnpm install` nella root e `pnpm install --dir server` per il server (le dipendenze di `server/package.json` sono `express`, `cors`, `socket.io`).

## Installazione e avvio

```powershell
pnpm install
pnpm install --dir server
pnpm dev
```

`pnpm dev` (via [`scripts/dev.mjs`](scripts/dev.mjs)) avvia insieme server Socket.io e client Vite con log `[SERVER]` / `[CLIENT]` e chiusura pulita con `Ctrl+C`.

| Comando | Effetto |
| :--- | :--- |
| `pnpm dev` | Avvia server (`3001`) + client Vite (`5173`) insieme |
| `pnpm dev -- --test-events` | Come `pnpm dev`, ma abilita gli eventi test solo in locale (`ENABLE_TEST_EVENTS=true` sul server, pulsante Test visibile) |
| `pnpm dev:server` | Avvia solo il server Socket.io su `http://localhost:3001` |
| `pnpm dev:client` | Avvia solo il client Vite su `http://localhost:5173` |
| `pnpm test` | Esegue la suite di test unitari e di integrazione Socket.io (`tests/`) |
| `pnpm lint` | Controllo statico del client con `oxlint` |
| `pnpm build` | Build di produzione del client in `dist/` |
| `pnpm preview` | Anteprima della build di produzione |

> Dopo aver modificato `server/server.js`, riavviare `pnpm dev` (`Ctrl+C` e poi `pnpm dev`) affinché il server carichi la nuova versione.

### Accesso dalla rete locale (LAN)

Vite è configurato con `host: true` e fa da proxy di `/socket.io` (HTTP + WebSocket) verso `http://127.0.0.1:3001`. Dallo stesso PC aprire `http://localhost:5173`, da un altro dispositivo sulla stessa rete `http://<IP-LAN>:5173` (con `http://`, non `https://`). Verificare di non essere su una rete Ospiti che isola i client e di avere il profilo Windows impostato su **Rete privata**.

## Struttura del progetto

```text
.
├── server/
│   ├── server.js            # Express + HTTP + Socket.io: stanze, sabot, turni, validazione mosse
│   └── package.json         # Dipendenze e script del server
├── src/
│   ├── App.jsx              # Client React: connessione, UI tavolo, pulsanti azione
│   ├── App.css              # Stili e griglia responsive multi-postazione
│   ├── components/hand.jsx  # Render delle carte di una mano
│   └── utility/
│       ├── nuovoMazzo.js        # Creazione e mescolata Fisher-Yates del sabot (6 mazzi)
│       ├── calcolaPunteggio.js  # Calcolo soft/hard degli assi
│       ├── statiGioco.js        # Costanti di stato mano/tavolo ed etichette
│       └── regoleMano.js        # puoFareSplit, puoFareDouble, puoFareStai, puoFareChiama
├── scripts/dev.mjs          # Avvio unificato server + client
├── vite.config.js           # host + proxy /socket.io
├── plan.md                  # Piano operativo, checklist e changelog
└── README.md
```

## Protocollo Socket.io

**Client → Server**

| Evento | Descrizione |
| :--- | :--- |
| `partita:inizia` | Avvia una nuova mano (da `ATTESA_GIOCATORI` o `FINE_MANO`), senza azzerare il sabot |
| `giocatore:impostaNome` | Imposta il nickname (`trim`, max 20 caratteri, fallback `Giocatore <posto>`) |
| `giocatore:chiama` | Pesca 1 carta; a `21` auto-`STAI`, oltre `21` → `PLAYER_SBALLATO`, poi avanza |
| `giocatore:sta` | Chiude la mano attiva con `STAI` (richiede almeno 2 carte) e avanza |
| `giocatore:raddoppia` | Double (`2×`): 1 carta, chiude la mano e avanza (consentito anche dopo Split) |
| `giocatore:split` | Divide una coppia di stesso rango in 2 mani (`daSplit: true`, re-split illimitato) |
| `partita:testDoppia`, `giocatore:testPescaDoppia` | Eventi di test per forzare coppie/split incatenati: **disattivati di default**, registrati solo con `ENABLE_TEST_EVENTS=true` |

**Server → Stanza**

| Evento | Descrizione |
| :--- | :--- |
| `tavolo:aggiornato` | Stato filtrato della stanza: postazioni, mani con flag `puoChiama`/`puoStai`/`puoSplit`/`puoDouble`/`attendeCartaDopoSplit`, carte banco (1ª coperta), `indiceTurno`, `faseTavolo`, contatore sabot, avvisi e `testEventsAbilitati` |

## Sicurezza e stato di sviluppo

Il server non invia mai il mazzo (`deck`) e rifiuta le azioni fuori turno o da socket non seduto. La prima carta del banco resta coperta fino a fine mano.

**Eventi di test spenti di default:** `partita:testDoppia` e `giocatore:testPescaDoppia` (che permetterebbero di forzare carte dal sabot) sono registrati solo quando la variabile d'ambiente `ENABLE_TEST_EVENTS` vale esattamente `"true"`, e il pulsante **Test Doppia** compare nell'UI solo in quel caso. Per attivarli in sviluppo locale:

```powershell
$env:ENABLE_TEST_EVENTS="true"; pnpm dev
# oppure, in modo equivalente e senza inoltrare il flag a Vite:
pnpm dev -- --test-events
```

In bash: `ENABLE_TEST_EVENTS=true pnpm dev`. Non impostare `ENABLE_TEST_EVENTS` in un deploy pubblico.

> **Verifiche consigliate prima di ogni modifica:** `node --check server/server.js`, `pnpm lint`, `pnpm build` e smoke test deterministici della logica di gioco (preload Node con `Math.random` pilotato). Le regole operative per lo sviluppo locale sono in `AGENTS.md` (file escluso da Git e presente solo in locale).

## Roadmap

La checklist completa, lo stato di avanzamento e il changelog sono in [`plan.md`](plan.md). I blocchi pre-merge (**Punti 1, 2 e 3**: auto-stand a 21, eventi test disattivati di default, README con screenshot reali e allineamento versione `0.4.0`) sono completati; restano la verifica manuale multi-scheda, il commit sul branch prima del merge su `main`, e poi i test versionati con script `test`, riconnessione/timer, deploy online, stanze private e rifiniture.
