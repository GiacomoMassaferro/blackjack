# Piano d'Azione & Checklist — Blackjack Multiplayer (Socket.io)

> **Stato:** Split (solo rango identico, mano attiva pesca subito 1 carta; altre aspettano il proprio turno), Double, Test Doppia, BJ del banco non rivelato all'avvio, Assicurazione, Test Assicurazione e Nickname personalizzato completati; test visivi confermati; regole salvate in `GEMINI.md` (in attesa di commit/push)  
> **Versione attuale:** `0.4.0`  
> **Branch:** `test-multiplayer` (ultimo commit pushato: `140cacc` — modifiche `0.4.0` ancora locali)  
> **Obiettivo:** Mantenere ed evolvere il Blackjack multiplayer reale con stanze Socket.io da massimo 4 giocatori, sabot persistente da 6 mazzi, avvio unificato/LAN e regole da casinò (Split illimitato e Double), tracciando ogni attività tramite checklist aggiornata.

---

## 1. Regole Fisse del Progetto

- [x] Mantenere la logica di base del Blackjack e le utility condivise in `src/utility/`.
- [x] Mantenere l'architettura **Express + HTTP + Socket.io** (server) e **React + Vite + `socket.io-client`** (client).
- [x] Commentare in italiano **ogni funzione** (scopo, parametri, valore di ritorno/effetti).
- [x] Usare **6 mazzi (312 carte)** nel sabot condiviso: **non** si azzera a ogni mano, ma solo quando le carte terminano.
- [x] Massima sicurezza anti-cheat: il `deck` non viene mai inviato al client; la prima carta del banco resta coperta (`🂠` / punteggio `"?"`) fino a fine mano; ogni mossa è validata lato server.
- [x] Ogni 4 giocatori si crea automaticamente una nuova stanza; le stanze vuote vengono eliminate immediatamente e la numerazione riutilizza sempre il numero più basso libero.
- [x] Aggiornare **sia la checklist sia il changelog** in questo `plan.md` ad ogni modifica.
- [x] Regole del piano salvate come regola sempre attiva del progetto in `GEMINI.md`.

> **Nota di allineamento con `suggerimenti/multiplayer/`:** le guide del repository sono seguite integralmente, adeguando il limite massimo da 3 (esempio guida) a **4 giocatori per stanza** con **multi-stanza automatica**.

---

## 2. Checklist Operativa Completa

### Fase 1 — Utility Condivise (`src/utility/`)
- [x] `nuovoMazzo.js`: estendere a `nuovoMazzo(numeroMazzi = 6)` (312 carte) mantenendo Fisher-Yates e commentando la funzione.
- [x] `calcolaPunteggio.js`: mantenere il calcolo soft/hard degli assi invariato e commentare la funzione.
- [x] `statiGioco.js`: conservare tutte le costanti/messaggi base e aggiungere `STATO_GIOCO.STAI`, `STATO_GIOCO.ATTESA_PROSSIMA_MANO`, `FASE_TAVOLO` ed `etichetteStato`.
- [x] `regoleMano.js`: creare `creaManoVuota()`, `puoFareSplit()` (2 carte di **stesso rango** — `10/10`, `J/J`, `Q/Q`, `K/K`, `A/A`, non valori misti come `K/Q` — re-split illimitato, con helper `estraiRango()`), `puoFareDouble()` (2 carte non ancora raddoppiate, consentito dopo Split / DAS) e `puoFareStai()` (almeno 2 carte), tutte commentate.

### Fase 2 — Server Multiplayer a Stanze (`server/server.js`)
- [x] Sostituire `const partite = new Map()` (1-a-1) con `stanze` + `socketAStanza` e Socket.io rooms (`socket.join` / `io.to(stanza.id).emit`).
- [x] Impostare `MAX_GIOCATORI = 4`: creazione automatica di nuove stanze quando le esistenti sono piene.
- [x] Eliminare immediatamente la stanza da `stanze` quando l'ultimo giocatore si disconnette (`rimuoviGiocatore`).
- [x] Riutilizzare il numero di stanza più basso libero (`trovaNumeroStanzaLibero`) evitando l'incremento infinito al refresh della pagina.
- [x] Riutilizzare il posto libero più basso (`1..4`) mantenendo le postazioni ordinate (`assegnaPostoLibero`).
- [x] Gestire il sabot condiviso da 6 mazzi persistente tra le mani con rigenerazione automatica solo a `deck.length === 0` e avviso al tavolo (`pescaCarta`).
- [x] Implementare la macchina dei turni rigorosa (`ottieniTurnoValido`, `avanzaTurno`, `avanzaManoOTurno`, `eseguiTurnoBanco`, `avviaMano`).
- [x] Gestire l'ingresso a metà mano (`ATTESA_PROSSIMA_MANO`) preservando `indiceTurno` anche se il nuovo arrivato occupa un posto inferiore.
- [x] Gestire le disconnessioni prima e durante il turno attivo senza bloccare la stanza.
- [x] Abilitare CORS dinamico (`origin: true`) per connessioni locali e LAN.
- [x] Aggiungere lo script `"start": "node server.js"` in `server/package.json`.

### Fase 3 — Split e Double (`src/utility/regoleMano.js`, `server/server.js`)
- [x] Ristrutturare ogni giocatore sul server con `mani[]` e `indiceManoAttiva` (mantenendo `playerHand`, `punteggio`, `stato` per retrocompatibilità).
- [x] Implementare `giocatore:split` (`gestisciSplit`) secondo il flusso corretto: la mano appena splittata (quella in gioco) **pesca automaticamente 1 carta** e può subito **Chiamare / Stai / Double / Split** se la mano lo permette; le altre mani derivate dallo split restano con **1 sola carta** e pescano la carta aggiuntiva **solo quando entrano in gioco** (una mano alla volta), con **re-split illimitato**. Split consentito solo su rango identico (`10/10`, `J/J`, `Q/Q`, `K/K`, `A/A`), non su valori misti (`K/Q`, `10/J`).
- [x] Bloccare `giocatore:sta` (`puoFareStai`) su mani da 1 sola carta dopo Split finché non viene pescata la 2ª carta.
- [x] Aggiungere modalità **Test Doppia** (`partita:testDoppia` e `giocatore:testPescaDoppia`) con `estraiCartaPerValore()` / `scegliValorePerTestDoppia()` che prelevano carte reali dal sabot da 6 mazzi per incatenare più Split consecutivi.
- [x] Marcare le mani derivate da Split con `daSplit: true` così un eventuale `21` non vale come Blackjack naturale.
- [x] Implementare `giocatore:raddoppia` (`gestisciRaddoppia`): pesca esattamente 1 carta, marca `raddoppiata: true`, chiude la mano (`PLAYER_SBALLATO` o `STAI`) e avanza il turno; consentito anche dopo Split (DAS).
- [x] Aggiornare `eseguiTurnoBanco` per confrontare ogni singola mano (`STAI`) indipendentemente contro il banco.
- [x] Esporre dal server i flag `puoStai`, `puoSplit`, `puoDouble`, `puoAssicurazione` e `attendeCartaDopoSplit` esclusivamente sulla mano attiva del giocatore di turno (`serializzaGiocatore`).
- [x] Non rivelare/chiudere la mano all'avvio se il banco ha Blackjack naturale: la partita resta giocabile e il confronto avviene a fine turno banco (BJ giocatore vs BJ banco = pareggio).
- [x] Mostrare pulsante **Assicurazione** solo quando la carta scoperta del banco è un Asso e il giocatore è alla prima decisione iniziale (`giocatore:assicurazione`).
- [x] Aggiungere **Test Assicurazione** (`partita:testAssicurazione` / `avviaManoTestAssicurazione`): forza l'Asso come **seconda carta** (upcard visibile) del banco più una carta coperta casuale; la prima carta resta coperta finché la mano non termina.

### Fase 4 — Client React e UI Multi-Postazione (`src/App.jsx`, `src/components/hand.jsx`, `src/App.css`)
- [x] Rimuovere import inutilizzati (`nuovoMazzo`, `calcolaPunteggio`, `useState` in `hand.jsx`).
- [x] Rimuovere l'invio automatico di `partita:inizia` al mount e il `setState` sincrono ridondante in `useEffect`.
- [x] Connettersi con `io()` sulla stessa origine (compatibile con `localhost` e LAN tramite proxy Vite).
- [x] Mostrare badge **Stanza** (`#N (X/4)`), **Sabot** (`carte / 312`, 6 mazzi) e **Connessione** (`Connesso` / `Disconnesso`).
- [x] Disegnare tutte le postazioni della stanza con etichetta `TU`, indicatore turno attivo animato e supporto multi-mano (`Mano 1`, `Mano 2`, ..., badge `SPLIT` e `2×`, verdetto individuale).
- [x] Aggiungere e abilitare dinamicamente i pulsanti: **Chiama Carta**, **Stai** (disabilitato su mano splittata da 1 carta), **Double (2×)**, **Split**, **Assicurazione** (solo con Asso scoperto del banco), **Test Doppia / Test: Prepara Doppia**, **Test Assicurazione** e **Distribuisci Carte / Nuova Mano**.
- [x] Mostrare messaggi chiari sulle mani splittate: la mano in gioco mostra azioni disponibili dopo la pesca automatica; le altre mostrano `"In attesa della 2ª carta"` finché non entrano in turno.
- [x] Commentare in italiano tutte le funzioni in `App.jsx` e `hand.jsx`.
- [x] Aggiornare `App.css` con griglia responsive per 4 sedie, espansione automatica postazione splittata (`postazione-split`), evidenziazione mano attiva e stili pulsanti `Double` / `Split` / `Assicurazione` / `Test Assicurazione`.

### Fase 5 — Avvio Unificato e Rete Locale (LAN)
- [x] Installare `socket.io-client` (`4.8.4`) dal lockfile esistente (`pnpm install`).
- [x] Creare [scripts/dev.mjs](scripts/dev.mjs) (zero dipendenze esterne, funzioni commentate) per avviare insieme server Socket.io e client Vite con log `[SERVER]` / `[CLIENT]` e chiusura pulita con `Ctrl+C`.
- [x] Aggiornare `package.json` con `dev` (tutto), `dev:client` e `dev:server`.
- [x] Inoltrare eventuali argomenti CLI extra (`pnpm dev -- ...`) a Vite da `scripts/dev.mjs`.
- [x] Configurare `vite.config.js` con `host: true` e proxy `/socket.io` (HTTP + WebSocket) verso `http://127.0.0.1:3001` (sia su `server` sia su `preview`).
- [x] Diagnosticare il mancato accesso da smartphone su `VIP-NET 2` (confermato server/proxy/firewall OK; causa probabile: sottorete `192.168.179.x` con isolamento client su rete ospiti FRITZ!Box e profilo Windows `Public`).

### Fase 6 — Test, Verifica e Git
- [x] Sintassi server (`node --check server/server.js`): superata.
- [x] Lint client (`oxlint`): **0 warning, 0 errori** (10 file).
- [x] Build produzione (`vite build`): superata.
- [x] Test unitari utility (`nuovoMazzo`, `calcolaPunteggio`, `statiGioco`, `regoleMano`): superati.
- [x] Test integrazione multiplayer Socket.io (9 client in 3 stanze `4+4+1`, riutilizzo posto libero, anti-cheat, blocco azioni fuori turno, `partita:inizia` ignorato a metà mano, disconnessione prima e durante il turno, ingresso a metà mano su posto inferiore, sabot persistente e rimescolamento a `0`, tutti i 6 esiti): superati.
- [x] Test proxy Vite 8 per Socket.io (`polling → websocket` e `websocket` diretto): superato.
- [x] Test unitario `puoFareStai()` e integrazione Split a **1 sola carta per mano**, blocco `Stai`/`Double`/`Split` finché ha 1 carta, avanzamento una mano alla volta (`Mano 1 → Mano 2` da 1 carta), **Test Doppia** con re-split incatenati (`1 → 2 → 3 → 4` mani), `giocatore:testPescaDoppia` e DAS: superati.
- [x] Test logica `trovaNumeroStanzaLibero()` (vuoto → `1`, occupato `1` → `2`, liberato `1` → `1`): superato.
- [x] Commit e push su GitHub fino alla `v0.2.3` (`140cacc` su `origin/test-multiplayer`).
- [x] Riavviare `pnpm dev` per caricare l'ultima versione di `server/server.js` (eseguito: verificato `partita:testAssicurazione` → `[🂠, A♥]`, `puoAssicurazione: true`).
- [x] Verifica manuale multi-scheda nel browser (e da smartphone su rete Wi-Fi principale o hotspot, non su rete ospiti): **confermata dall'utente**.
- [x] Riavviare `pnpm dev` dopo l'aggiunta del nickname e verificare `giocatore:impostaNome`.
- [x] Commit e push su GitHub delle modifiche `0.4.0` (Split/Double/Test Doppia/Assicurazione/BJ banco/Nickname) e di questo `plan.md` aggiornato.

### Fase 7 — Backlog / Prossimi Miglioramenti (Da decidere)
- [ ] Eventuale regola restrittiva su Split di Assi (una sola carta distribuita salvo ri-split su un altro Asso).
- [x] Split solo per rango identico (`10/10`, `J/J`, `Q/Q`, `K/K`, `A/A`) anziché pari valore (`10/J/Q/K`): **implementato in `0.4.0`** (`puoFareSplit` + `estraiRango`).
- [ ] Sistema puntate, saldo fiche e pagamento vincite (`3:2` Blackjack naturale, `2×` Double) e risoluzione economica dell'assicurazione (l'assicurazione è ora solo flag/offerto, senza pagamento).
- [x] Nickname personalizzato scelto dal giocatore al collegamento: **implementato in `0.4.0`** (campo nell'header + `giocatore:impostaNome`, persistenza in `localStorage`).
- [ ] Cut card / rimescolamento sabot a soglia (es. ~20–25% carte residue) invece che solo a `0`.
- [ ] Test E2E visivo automatizzato nel browser multi-scheda.

---

## 3. Riepilogo Architettura Attuale

### 3.1 Struttura Dati `stanza`, `giocatore` e `mano`

```js
// Stanza sul server (Map `stanze`)
{
  id: "stanza-1",
  numero: 1,                  // Più piccolo intero positivo libero
  deck: [],                   // Sabot condiviso da 6 mazzi (312 carte)
  mazziInGioco: 6,
  dealerHand: [],
  giocatori: [
    {
      id: "socket.id",
      posto: 1,               // Sedia 1..4
      nome: "Giocatore 1",
      indiceManoAttiva: 0,    // Indice della mano in gioco (-1 se nessuna)
      assicurazione: false,   // true se ha preso l'assicurazione (upcard banco = Asso)
      assicurazioneDecisa: false, // impedisce di riproporre l'assicurazione dopo la prima azione
      mani: [
        {
          carte: [],
          punteggio: 0,
          stato: "IN_CORSO",  // o STAI, PLAYER_SBALLATO, BLACKJACK, VITTORIA, SCONFITTA, PAREGGIO, DEALER_SBALLATO, ATTESA_PROSSIMA_MANO
          raddoppiata: false, // true dopo Double (2×)
          daSplit: false      // true dopo Split (21 ≠ Blackjack naturale)
        }
      ]
    }
  ],
  indiceTurno: -1,            // Giocatore di turno (-1 se nessun turno attivo)
  faseTavolo: "ATTESA_GIOCATORI", // ATTESA_GIOCATORI | IN_GIOCO | TURNO_BANCO | FINE_MANO
  avvisoTavolo: null          // Messaggio informativo (es. rimescolamento sabot)
}

// Nota: `costruisciStatoTavolo` espone l'upcard del banco come seconda carta (dealerHand[1]);
// la prima (dealerHand[0]) resta coperta con 🂠 / punteggio "?" fino a fine mano.
// In `serializzaGiocatore` ogni mano visibile include anche `assicurata` (derivato da giocatore.assicurazione)
// e i flag `puoStai`, `puoSplit`, `puoDouble`, `puoAssicurazione`, `attendeCartaDopoSplit` solo sulla mano attiva.
```

### 3.2 Eventi Socket.io

| Evento | Direzione | Descrizione |
| :--- | :--- | :--- |
| `tavolo:aggiornato` | Server → Stanza | Stato completo filtrato (`stanzaId`, `numeroStanza`, `maxGiocatori`, `giocatori` con `mani[]`, `assicurazione`, `puoStai`, `puoSplit`, `puoDouble`, `puoAssicurazione`, `assicurata`, `attendeCartaDopoSplit`, `carteBanco`, `punteggioBanco`, `indiceTurno`, `faseTavolo`, `numeroCarteMazzo`, `totaleCarteSabot`, `mazziInGioco`, `avvisoTavolo`). |
| `partita:inizia` | Client → Server | Avvia una nuova mano se la stanza è in `ATTESA_GIOCATORI` o `FINE_MANO` e c'è almeno 1 giocatore. Non azzera il sabot. |
| `giocatore:chiama` | Client → Server | Pesca 1 carta per la mano attiva del giocatore di turno; se supera 21 passa a `PLAYER_SBALLATO` e avanza. |
| `giocatore:sta` | Client → Server | Chiude la mano attiva con `STAI` (richiede almeno 2 carte) e avanza alla mano/turno successivo. |
| `giocatore:raddoppia` | Client → Server | Double (2×) sulle prime 2 carte (anche dopo Split): pesca 1 sola carta, chiude la mano (`PLAYER_SBALLATO` o `STAI`) e avanza. |
| `giocatore:split` | Client → Server | Divide una coppia di **stesso rango** (`10/10`, `J/J`, `Q/Q`, `K/K`, `A/A`) in due mani da **1 sola carta ciascuna** (`daSplit: true`): la mano in gioco pesca subito la 2ª carta e può agire (Chiama/Stai/Double/Split se possibile); le altre mani pescano la 2ª carta solo quando entrano in turno, con re-split illimitato. |
| `giocatore:assicurazione` | Client → Server | Accetta l'assicurazione sulla mano iniziale quando l'upcard del banco è un Asso (prima decisione). |
| `giocatore:impostaNome` | Client → Server | Imposta/aggiorna il nickname del giocatore (trim, max 20 caratteri, fallback `Giocatore <posto>`) e ritrasmette lo stato della stanza. |
| `partita:testDoppia` | Client → Server | *(Test)* Avvia una mano forzando una coppia reale dal sabot per il giocatore richiedente e preparando fino a 3 carte uguali in cima al sabot per incatenare più Split. |
| `partita:testAssicurazione` | Client → Server | *(Test)* Avvia una mano forzando l'upcard del banco ad Asso (asso crudo) + carta coperta casuale per testare l'assicurazione. |
| `giocatore:testPescaDoppia` | Client → Server | *(Test)* Su mano attiva splittata da 1 sola carta, pesca dal sabot una seconda carta dello stesso valore per testare split incatenati ulteriori. |

### 3.3 Note Operative Locali / LAN
- **Avvio:** `pnpm dev` dalla root avvia insieme server (`3001`) e Vite (`5173`). Dopo modifiche a `server/server.js`, riavviare sempre `pnpm dev` (`Ctrl+C`, poi `pnpm dev`).
- **Accesso da altri dispositivi:** aprire `http://<IP-WiFi>:5173` (con `http://`, non `https://`). Sulla rete `VIP-NET 2` (`192.168.179.x`, gateway FRITZ!Box) verificare di non essere sulla **rete Ospiti** (che isola i client tra loro) e impostare il profilo Windows su **Rete privata**. In alternativa, testare tramite hotspot del telefono.

---

## 4. Changelog

### [0.4.0] - 2026-12-21
- **Fix flusso Split (UX/turni):** `gestisciSplit` in `server/server.js` divide la coppia in due mani da **1 sola carta**; la mano in gioco **pesca subito automaticamente la 2ª carta** e può quindi **Chiama / Stai / Double / Split** se la mano lo permette. Le altre mani derivate dallo split **non pescano** la carta aggiuntiva finché non entrano in gioco (la 2ª carta viene pescata automaticamente solo al proprio turno, una mano alla volta).
- **Blocco `Stai` post-split:** aggiunta `puoFareStai()` in `src/utility/regoleMano.js` e validazione server/client (`puoStai`, `attendeCartaDopoSplit`) che impedisce `Stai`, `Double` e `Split` finché la mano ha 1 sola carta.
- **Bottone Test Doppia:** aggiunti `partita:testDoppia`, `giocatore:testPescaDoppia`, `estraiCartaPerValore()`, `scegliValorePerTestDoppia()` e `avviaManoTestDoppia()` sul server + pulsante `Test Doppia` / `Test: Carta Doppia` in `App.jsx` (stile `.test-btn` in `App.css`) per forzare coppie reali dal sabot e incatenare più Split consecutivi.
- **Split su rango identico:** `puoFareSplit()` in `src/utility/regoleMano.js` ora confronta il rango (`estraiRango()`), consentendo lo Split solo su `10/10`, `J/J`, `Q/Q`, `K/K`, `A/A` e bloccando i misti di pari valore (`K/Q`, `10/J`).
- **BJ naturale del banco non rivelato all'avvio:** rimossa la chiusura immediata della mano in `finalizzaAvvioMano`; la partita resta sempre giocabile (anche con 21 del banco) e il confronto avviene a fine turno banco (BJ giocatore vs BJ naturale banco = pareggio). Aggiunta offerta **Assicurazione** (`puoAssicurazione`, evento `giocatore:assicurazione`, pulsante UI) solo quando l'upcard del banco è un Asso e il giocatore è alla prima decisione iniziale; aggiunto tasto **Test Assicurazione** (`partita:testAssicurazione`) che forza l'Asso come **seconda carta** (upcard visibile) + carta coperta casuale, mantenendo la prima carta coperta.
- **Nickname personalizzato:** campo `Nickname` nell'header di `src/App.jsx` con persistenza in `localStorage` e riapplicazione a ogni (ri)connessione; nuovo handler `giocatore:impostaNome` / `gestisciImpostaNome()` / `normalizzaNomeGiocatore()` in `server/server.js` (trim, max 20 caratteri, fallback `Giocatore <posto>`) + stile `.nickname-field` in `App.css`.
- Aggiornati checklist, architettura dati, tabella eventi Socket.io e changelog in `plan.md`; regole piano in `GEMINI.md`. *Verificato con `node --check`, `oxlint` (0/0), `vite build` e test su porta separata (`Test Assicurazione` → `[🂠, A♠]` con `puoAssicurazione: true`; split rango identico); test visivi multi-scheda confermati.* *(Da committare.)*

### [0.3.0] - 2026-12-21
- Aggiunta utility `src/utility/regoleMano.js` (`creaManoVuota`, `puoFareSplit`, `puoFareDouble`).
- Implementati `giocatore:split` (re-split illimitato, `daSplit: true`) e `giocatore:raddoppia` (Double / DAS) in `server/server.js` con struttura `mani[]` e verdetti individuali per mano.
- Aggiornati `src/App.jsx` e `src/App.css` con pulsanti **Double (2×)** e **Split**, vista multi-mano affiancata, evidenziazione mano attiva e badge `SPLIT`/`2×`.
- Riscritto `plan.md` trasformandolo in un piano operativo completo con checklist viva, architettura aggiornata e backlog.
- *Verificato:* `node --check`, `oxlint` (0/0), `vite build`, test unitari, test integrazione Split/DAS/Double e re-split deterministico (`1 → 5` mani). *(Da committare.)*

### [0.2.3] - 2026-12-21
- Sostituito `contatoreStanze` con `trovaNumeroStanzaLibero()` in `server/server.js` per riutilizzare sempre il numero di stanza più basso libero (evitando incrementi al refresh). *(Incluso nel commit `140cacc`.)*

### [0.2.2] - 2026-12-21
- Configurato `vite.config.js` con `host: true` e proxy `/socket.io` (HTTP + WebSocket) verso `http://127.0.0.1:3001`.
- Aggiornato `src/App.jsx` a `io()` (stessa origine) e `server/server.js` con CORS `origin: true`.
- Inoltrati gli argomenti CLI extra da `scripts/dev.mjs` a Vite. *(Incluso nel commit `140cacc`.)*

### [0.2.1] - 2026-12-21
- Creato `scripts/dev.mjs` per avviare server e client insieme con `pnpm dev` (log `[SERVER]`/`[CLIENT]`, chiusura pulita con `Ctrl+C`).
- Aggiornato `package.json` con `dev`, `dev:client`, `dev:server`. *(Incluso nel commit `140cacc`.)*

### [0.2.0] - 2026-12-21
- Implementato multiplayer multi-stanza Socket.io (`MAX_GIOCATORI = 4`, eliminazione stanze vuote, riutilizzo posto libero, ingresso a metà mano, riallineamento disconnessioni, anti-cheat).
- Esteso `nuovoMazzo.js` a 6 mazzi persistenti (312 carte) con rimescolamento solo a esaurimento.
- Aggiornati `statiGioco.js`, `calcolaPunteggio.js`, `App.jsx`, `hand.jsx`, `App.css`, `server/package.json` con commenti in italiano su ogni funzione.
- Installato `socket.io-client` (`4.8.4`) e verificato con test integrazione (9 client / 3 stanze, proxy LAN, esaurimento sabot), `oxlint` e `vite build`. *(Incluso nel commit `140cacc`.)*

### [0.1.0] - 2026-12-21
- Pianificazione iniziale e analisi dell'intero repository (`src/`, `server/`, `suggerimenti/multiplayer/`).
