# Piano d'Azione & Checklist — Blackjack Multiplayer (Socket.io)

> **Stato:** Punti 1, 2, 3 e 5 **committati e pushati** (`ea5c3e8` su `origin/test-multiplayer`). **Nell'albero di lavoro (non ancora committato): Punto 4 completato** (suite `tests/` con `node:test`, porta effimera `PORT=0`, script `pnpm test` funzionante in root e `server/` — 3 run consecutive 14/14 passate). **Metodo di lavoro obbligatorio (deciso dall'utente): un punto alla volta, chiudere e verificare il punto prima di iniziare il successivo**, aggiornando checklist e changelog a ogni chiusura. Prossimo punto in serie: **Punto 6** (riconnessione trasparente con `sessionId` + grace period e timer di turno anti-AFK).  
> **Versione attuale:** `0.4.0` (`package.json` root e `server/package.json` allineati al piano)  
> **Branch:** `test-multiplayer` (sincronizzato con `origin/test-multiplayer` al commit `ea5c3e8`) — target merge: `main`  
> **Obiettivo:** Portare il Blackjack multiplayer Socket.io (stanze da 4, sabot da 6 mazzi, Split/Double) prima a uno stato sicuro e mergiabile su `main`, poi a stabilità dei test, riconnessione/timer, deploy online, stanze private e rifiniture di regole/UX, tracciando tutto nelle checklist sottostanti.

---

## 1. Regole Fisse del Progetto

- [x] Mantenere la logica di base del Blackjack e le utility condivise in `src/utility/`.
- [x] Mantenere l'architettura **Express + HTTP + Socket.io** (server) e **React + Vite + `socket.io-client`** (client).
- [x] Commentare in italiano **ogni funzione** (scopo, parametri, valore di ritorno/effetti).
- [x] Usare **6 mazzi (312 carte)** nel sabot condiviso: **non** si azzera a ogni mano. Stato attuale: rimescolamento solo a `deck.length === 0`; con il **punto 9 (Fase 10)** passerà a **cut card** con rimescolamento al raggiungimento della soglia, anche a metà mano (da aggiornare allora anche in `AGENTS.md`).
- [x] Massima sicurezza anti-cheat: il `deck` non viene mai inviato al client; la prima carta del banco resta coperta (`🂠` / punteggio `"?"`) fino a fine mano; ogni mossa è validata lato server.
  - [x] Auto-stand lato server a 21 (punto 1, verificato con smoke test deterministici).
  - [x] Estensione anti-cheat completata: **eventi test/cheat disabilitati di default** salvo `ENABLE_TEST_EVENTS=true` in locale (punto 2).
- [x] Ogni 4 giocatori si crea automaticamente una nuova stanza; le stanze vuote vengono eliminate immediatamente e la numerazione riutilizza sempre il numero più basso libero.
- [x] Aggiornare **sia la checklist sia il changelog** in questo `plan.md` ad ogni modifica.
- [x] Regole operative del progetto salvate in `AGENTS.md` (**file locale escluso da Git** tramite `.git/info/exclude`, non committato su GitHub), in sostituzione del precedente `GEMINI.md` (rimosso).

> **Nota di allineamento con `suggerimenti/multiplayer/`:** le guide del repository sono seguite integralmente, adeguando il limite massimo da 3 (esempio guida) a **4 giocatori per stanza** con **multi-stanza automatica**.

---

## 2. Checklist Operativa Completa

### Fase 1 — Utility Condivise (`src/utility/`)
- [x] `nuovoMazzo.js`: estendere a `nuovoMazzo(numeroMazzi = 6)` (312 carte) mantenendo Fisher-Yates e commentando la funzione.
- [x] `calcolaPunteggio.js`: mantenere il calcolo soft/hard degli assi invariato e commentare la funzione.
- [x] `statiGioco.js`: conservare tutte le costanti/messaggi base e aggiungere `STATO_GIOCO.STAI`, `STATO_GIOCO.ATTESA_PROSSIMA_MANO`, `FASE_TAVOLO` ed `etichetteStato`.
- [x] `regoleMano.js`: creare `creaManoVuota()`, `puoFareSplit()` (2 carte di **stesso rango** — `10/10`, `J/J`, `Q/Q`, `K/K`, `A/A`, non valori misti come `K/Q` — re-split illimitato, con helper `estraiRango()`), `puoFareDouble()` (2 carte non ancora raddoppiate, consentito dopo Split / DAS), `puoFareStai()` (almeno 2 carte) e `puoFareChiama()` (`calcolaPunteggio(mano.carte) < 21`, aggiunto al punto 1), tutte commentate. *(Evoluzione prevista: regole specifiche Split Assi al punto 10a.)*

### Fase 2 — Server Multiplayer a Stanze (`server/server.js`)
- [x] Sostituire `const partite = new Map()` (1-a-1) con `stanze` + `socketAStanza` e Socket.io rooms (`socket.join` / `io.to(stanza.id).emit`).
- [x] Impostare `MAX_GIOCATORI = 4`: creazione automatica di nuove stanze quando le esistenti sono piene.
- [x] Eliminare immediatamente la stanza da `stanze` quando l'ultimo giocatore si disconnette (`rimuoviGiocatore`).
- [x] Riutilizzare il numero di stanza più basso libero (`trovaNumeroStanzaLibero`) evitando l'incremento infinito al refresh della pagina.
- [x] Riutilizzare il posto libero più basso (`1..4`) mantenendo le postazioni ordinate (`assegnaPostoLibero`).
- [x] Gestire il sabot condiviso da 6 mazzi persistente tra le mani con rigenerazione automatica solo a `deck.length === 0` e avviso al tavolo (`pescaCarta`). *(Cut card previsto al punto 9.)*
- [x] Implementare la macchina dei turni rigorosa (`ottieniTurnoValido`, `avanzaTurno`, `avanzaManoOTurno`, `eseguiTurnoBanco`, `avviaMano`). *(Auto-stand a 21 completato al punto 1; manca il timer di turno anti-AFK: punto 6.)*
- [x] Gestire l'ingresso a metà mano (`ATTESA_PROSSIMA_MANO`) preservando `indiceTurno` anche se il nuovo arrivato occupa un posto inferiore.
- [x] Gestire le disconnessioni prima e durante il turno attivo senza bloccare la stanza. *(Solo chiusura socket con rimozione immediata: il refresh della pagina genera un nuovo `socket.id` e fa perdere posto/mano, e un AFK connesso blocca il tavolo — punto 6.)*
- [x] Abilitare CORS dinamico (`origin: true`) per connessioni locali e LAN. *(Per l'online andrà reso configurabile via env — punto 7.)*
- [x] Aggiungere lo script `"start": "node server.js"` in `server/package.json`.

### Fase 3 — Split e Double (`src/utility/regoleMano.js`, `server/server.js`)
- [x] Ristrutturare ogni giocatore sul server con `mani[]` e `indiceManoAttiva` (mantenendo `playerHand`, `punteggio`, `stato` per retrocompatibilità).
- [x] Implementare `giocatore:split` (`gestisciSplit`) secondo il flusso corretto: la mano appena splittata (quella in gioco) **pesca automaticamente 1 carta** e può subito **Chiamare / Stai / Double / Split** se la mano lo permette; le altre mani derivate dallo split restano con **1 sola carta** e pescano la carta aggiuntiva **solo quando entrano in gioco** (una mano alla volta), con **re-split illimitato**. Split consentito solo su rango identico (`10/10`, `J/J`, `Q/Q`, `K/K`, `A/A`), non su valori misti (`K/Q`, `10/J`).
- [x] Bloccare `giocatore:sta` (`puoFareStai`) su mani da 1 sola carta dopo Split finché non viene pescata la 2ª carta.
- [x] Aggiungere modalità **Test Doppia** (`partita:testDoppia` e `giocatore:testPescaDoppia`) con `estraiCartaPerValore()` / `scegliValorePerTestDoppia()` che prelevano carte reali dal sabot da 6 mazzi per incatenare più Split consecutivi. *(Protetti dietro `ENABLE_TEST_EVENTS=true` al punto 2.)*
- [x] Marcare le mani derivate da Split con `daSplit: true` così un eventuale `21` non vale come Blackjack naturale.
- [x] Implementare `giocatore:raddoppia` (`gestisciRaddoppia`): pesca esattamente 1 carta, marca `raddoppiata: true`, chiude la mano (`PLAYER_SBALLATO` o `STAI`) e avanza il turno; consentito anche dopo Split (DAS).
- [x] Aggiornare `eseguiTurnoBanco` per confrontare ogni singola mano (`STAI`) indipendentemente contro il banco.
- [x] Esporre dal server i flag `puoChiama`, `puoStai`, `puoSplit`, `puoDouble` e `attendeCartaDopoSplit` esclusivamente sulla mano attiva del giocatore di turno (`serializzaGiocatore`). *(`puoAssicurazione` rimosso con il punto 5; `puoChiama` aggiunto al punto 1.)*
- [x] Non rivelare/chiudere la mano all'avvio se il banco ha Blackjack naturale: la partita resta giocabile e il confronto avviene a fine turno banco (BJ giocatore vs BJ banco = pareggio; 21 non naturale vs BJ banco = sconfitta, assegnata in `eseguiTurnoBanco` al punto 1).
- [x] ~~Mostrare pulsante **Assicurazione**~~ **Rimosso al punto 5 (Opzione A)**: eliminati pulsante Assicurazione, evento `giocatore:assicurazione` e flag `assicurazione` / `assicurazioneDecisa` / `assicurata` / `puoAssicurazione` perché privi di pagamento e offerti solo a turno. Ritorno previsto solo insieme a puntate/saldo (Fase 11).
- [x] ~~Aggiungere **Test Assicurazione** (`partita:testAssicurazione`)~~ **Rimosso al punto 5 (Opzione A)** insieme a `avviaManoTestAssicurazione` e al pulsante dedicato: restano solo `partita:testDoppia` e `giocatore:testPescaDoppia`, da proteggere dietro `ENABLE_TEST_EVENTS` (punto 2).

### Fase 4 — Client React e UI Multi-Postazione (`src/App.jsx`, `src/components/hand.jsx`, `src/App.css`)
- [x] Rimuovere import inutilizzati (`nuovoMazzo`, `calcolaPunteggio`, `useState` in `hand.jsx`).
- [x] Rimuovere l'invio automatico di `partita:inizia` al mount e il `setState` sincrono ridondante in `useEffect`.
- [x] Connettersi con `io()` sulla stessa origine (compatibile con `localhost` e LAN tramite proxy Vite).
- [x] Mostrare badge **Stanza** (`#N (X/4)`), **Sabot** (`carte / 312`, 6 mazzi) e **Connessione** (`Connesso` / `Disconnesso`).
- [x] Disegnare tutte le postazioni della stanza con etichetta `TU`, indicatore turno attivo animato e supporto multi-mano (`Mano 1`, `Mano 2`, ..., badge `SPLIT` e `2×`, verdetto individuale).
- [x] Aggiungere e abilitare dinamicamente i pulsanti: **Chiama Carta** (disabilitato a `21` tramite `puoChiama` dal punto 1), **Stai** (disabilitato su mano splittata da 1 carta), **Double (2×)**, **Split**, **Test Doppia / Test: Prepara Doppia** e **Distribuisci Carte / Nuova Mano**. *(`Assicurazione` e `Test Assicurazione` rimossi al punto 5; pulsante Test mostrato solo se `testEventsAbilitati` dal server — punto 2.)*
- [x] Mostrare messaggi chiari sulle mani splittate: la mano in gioco mostra azioni disponibili dopo la pesca automatica; le altre mostrano `"In attesa della 2ª carta"` finché non entrano in turno.
- [x] Commentare in italiano tutte le funzioni in `App.jsx` e `hand.jsx`.
- [x] Aggiornare `App.css` con griglia responsive per 4 sedie, espansione automatica postazione splittata (`postazione-split`), evidenziazione mano attiva e stili pulsanti `Double` / `Split` / `Test Doppia`. *(Rimossi stili `.insurance-btn` e `.test-insurance-btn` al punto 5.)*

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
- [x] Test unitari utility (`nuovoMazzo`, `calcolaPunteggio`, `statiGioco`, `regoleMano`): superati *(eseguiti come script ad-hoc non committati — da salvare in repo al punto 4)*.
- [x] Test integrazione multiplayer Socket.io (9 client in 3 stanze `4+4+1`, riutilizzo posto libero, anti-cheat, blocco azioni fuori turno, `partita:inizia` ignorato a metà mano, disconnessione prima e durante il turno, ingresso a metà mano su posto inferiore, sabot persistente e rimescolamento a `0`, tutti i 6 esiti): superati *(script usa-e-getta, **non presenti nella repo** — salvataggio e script `test` previsti al punto 4)*.
- [x] Test proxy Vite 8 per Socket.io (`polling → websocket` e `websocket` diretto): superato *(script ad-hoc non committato)*.
- [x] Test unitario `puoFareStai()` e integrazione Split a **1 sola carta per mano**, blocco `Stai`/`Double`/`Split` finché ha 1 carta, avanzamento una mano alla volta (`Mano 1 → Mano 2` da 1 carta), **Test Doppia** con re-split incatenati (`1 → 2 → 3 → 4` mani), `giocatore:testPescaDoppia` e DAS: superati *(script ad-hoc non committato; nota: i test Split useranno `ENABLE_TEST_EVENTS=true` solo dove strettamente necessario)*.
- [x] Test logica `trovaNumeroStanzaLibero()` (vuoto → `1`, occupato `1` → `2`, liberato `1` → `1`): superato *(script ad-hoc non committato)*.
- [x] Commit e push su GitHub fino alla `v0.2.3` (`140cacc` su `origin/test-multiplayer`).
- [x] Riavviare `pnpm dev` per caricare l'ultima versione di `server/server.js` *(verifica storica della 0.4.0 su Test Assicurazione, funzionalità poi rimossa al punto 5)*.
- [x] Verifica manuale multi-scheda nel browser (e da smartphone su rete Wi-Fi principale o hotspot, non su rete ospiti): **confermata dall'utente**.
- [x] Riavviare `pnpm dev` dopo l'aggiunta del nickname e verificare `giocatore:impostaNome`.
- [x] Commit e push su GitHub delle modifiche `0.4.0` (Split/Double/Test Doppia/Assicurazione/BJ banco/Nickname) e di questo `plan.md` aggiornato.

### Fase 7 — Prima del merge su `main` (Priorità 1–3, bloccanti)
> **Blocco merge:** `test-multiplayer` **non** va mergiato su `main` finché i punti 1, 2 e 3 non sono completati e verificati.

#### Punto 1 — Bug del 21: auto-stand lato server e confronto con BJ banco (implementato, non ancora committato)
> **Decisione concordata con l'utente (2026-12-28):** *BJ naturale = solo 2 carte iniziali non da split*; ogni 21 non naturale (Chiama/Double/2ª carta post-split, anche A+figura) è **21 normale** → auto-`STAI` e avanzamento, mai `BLACKJACK`. Il banco con BJ naturale **non chiude la mano in anticipo né fa sconfitta automatica a inizio mano**: la mano resta giocabile; la `SCONFITTA` arriva **solo al confronto finale** in `eseguiTurnoBanco` per mani `STAI` non naturali contro BJ naturale banco. Implementato con modifica diretta (patch `.patch` mai fornita).
- [x] `src/utility/regoleMano.js`: aggiunta `puoFareChiama(mano)` (`calcolaPunteggio(mano.carte) < 21`).
- [x] `server/server.js`: `serializzaGiocatore` espone `puoChiama`; `gestisciChiamaCarta` rifiuta `!puoFareChiama(mano)`, chiude a `> 21` (`PLAYER_SBALLATO`) o `=== 21` (`STAI`) e avanza una sola volta via `avanzaManoOTurno`; `assicuraSecondaCartaMano` chiude a 21 (`STAI`) o sballo la 2ª carta automatica post-split; `avanzaTurno` (con propagazione se la mano nuova si chiude subito), `avanzaManoOTurno` (loop `while`), `gestisciSplit` e `rimuoviGiocatore` gestiscono la cascata senza doppi avanzamenti/broadcast; `eseguiTurnoBanco` assegna `SCONFITTA` alle mani `STAI` non naturali quando `dealerHaBlackjackNaturale` (BJ giocatore vs BJ banco resta `PAREGGIO`).
- [x] `src/App.jsx`: `puoChiama = isMioTurno && Boolean(manoAttivaCorrente?.puoChiama ?? true)` e pulsante **Chiama Carta** `disabled={!puoChiama}`.
- [x] Verifiche: `node --check server/server.js`, `node --check src/utility/regoleMano.js`, `pnpm lint`, `pnpm build` OK; 4 smoke test Socket.io deterministici (preload `.cjs` con `Math.random` pilotato per Fisher-Yates in `nuovoMazzo`, script temporaneo in Temp poi eliminato) tutti superati: (A) Chiama a 21 vs BJ banco → `STAI` poi `SCONFITTA` finale (non `PAREGGIO`), mano giocata fino a `FINE_MANO`; (B) split `10/10` + `A♥` → 21 `STAI` `daSplit: true` non `BLACKJACK` e turno alla Mano 2 (`15`, `puoChiama: true`) poi sballo; (C) doppio 21 post-split consecutivo → cascata a `FINE_MANO` senza mani a 21 giocabili; (D) 21 al Chiama con 2 giocatori → passa al giocatore successivo e ulteriori `giocatore:chiama` del primo sono ignorati.

#### Punto 2 — Eventi test/cheat spenti di default, riattivabili solo in locale (implementato, non ancora committato)
> **Soluzione applicata (Opzione A consigliata):** registrazione condizionale dei listener + guard difensivo nelle funzioni + flag `testEventsAbilitati` nel payload `tavolo:aggiornato` + comodità `--test-events` in `scripts/dev.mjs`. Nessuna patch `.patch` fornita, modifica diretta.
- [x] `server/server.js`: costante `TEST_EVENTS_ABILITATI = process.env.ENABLE_TEST_EVENTS === "true"` (confronto stringa esatto: assente/`false` = spento); listener `partita:testDoppia` e `giocatore:testPescaDoppia` registrati **solo** se abilitati (in produzione i pacchetti non hanno handler); guard `if (!TEST_EVENTS_ABILITATI) return;` anche in `avviaManoTestDoppia` e `gestisciTestPescaDoppia`; `costruisciStatoTavolo` espone `testEventsAbilitati`.
- [x] Avvio locale esplicito: PowerShell `$env:ENABLE_TEST_EVENTS="true"; pnpm dev`, bash `ENABLE_TEST_EVENTS=true pnpm dev`, oppure `pnpm dev -- --test-events` (flag gestito da `scripts/dev.mjs`: imposta `ENABLE_TEST_EVENTS=true` solo sul processo server e **non** lo inoltra a Vite). Mai attivo di default in produzione.
- [x] `src/App.jsx`: stato `testEventsAbilitati` (default `false`, fail-closed) popolato da `tavolo:aggiornato`; pulsante **Test Doppia / Test: Prepara Doppia** renderizzato solo quando il flag è `true`. `README.md` sezione "Sicurezza e stato di sviluppo" riscritta in positivo con le istruzioni di attivazione.
- [x] Fix difensivi emersi dalla revisione del codice (vedi changelog): `puoChiama` fail-closed (`?? false`) e flag completi nel fallback `ottieniManiGiocatore`; `if (socket.connected) gestisciConnessione()` dopo la registrazione dei listener; guard `stanza.dealerHand[1] ?? { card: "", value: 0 }`.
- [ ] Verifica manuale multi-scheda con `pnpm dev`: assenza del pulsante Test e inefficacia di `socket.emit('partita:testDoppia')` da console senza `ENABLE_TEST_EVENTS=true` (da eseguire con browser, insieme allo smoke test manuale qui sotto).

#### Punto 3 — README multiplayer con screenshot e allineamento versione
- [x] Riscritto `README.md` (sostituito il template `React + Vite`) in italiano per il progetto multiplayer:
  - [x] Titolo, descrizione del gioco e funzionalità multiplayer (stanze da 4, sabot condiviso 6 mazzi, turni lato server, Split/Double, nickname, anti-cheat con hole card coperta).
  - [x] Requisiti e installazione (`Node >= 20`, `pnpm`, `pnpm install` root + `pnpm install --dir server` — `server/node_modules` separato presente).
  - [x] Comandi di avvio documentati (`pnpm dev`, `pnpm dev:server`, `pnpm dev:client`, `pnpm lint`, `pnpm build`, `pnpm preview`) e accesso LAN `http://<IP-LAN>:5173`; **non** è stato inventato uno script `pnpm test` inesistente (test pianificati al punto 4).
  - [x] Regole implementate (Split solo stesso rango, DAS, 21 post-split non naturale e auto-stand, BJ banco non rivelato all'avvio ma vincente al confronto finale, assicurazione rimossa finché non esiste economia — punti 1 e 5) e rinvio alla roadmap in `plan.md`.
  - [x] Struttura directory (`server/`, `src/`, `scripts/`, `vite.config.js`, `plan.md`, `AGENTS.md`) e tabelle eventi Socket.io principali.
  - [x] Sezione sicurezza del README allineata al Punto 2: spiega che `partita:testDoppia` / `giocatore:testPescaDoppia` sono spenti di default e come attivarli solo in locale (`ENABLE_TEST_EVENTS=true` o `pnpm dev -- --test-events`).
- [x] **Screenshot reali** dell'app multiplayer salvati in `docs/screenshots/` (`tavolo-iniziale.png`, `partita-in-corso-split.png`, `fine-mano.png`) e inclusi nel `README.md` con path relativi (`![...](docs/screenshots/...)`). Verificato che `.gitignore` non li esclude. **`fine-mano.png` rigenerato** perché lo scatto precedente era stato catturato prematuramente durante il turno di `Giocatore 4` con carta del banco ancora coperta (`?`).
- [x] Allineata versione: `package.json` root `"version": "0.4.0"` (da `"0.0.0"`) e `server/package.json` `"version": "0.4.0"` + `"description": "Server Express + Socket.io per il Blackjack multiplayer"` (da `"1.0.0"` e `""`), coerenti con `plan.md`.

#### Checkpoint pre-merge `test-multiplayer` → `main`
- [x] Punto 1 implementato e verificato (modifica diretta concordata); `[x]` Punto 2 implementato (Opzione A), verifica manuale browser ancora da eseguire.
- [x] Punto 3 completato: `README.md` multiplayer riscritto con 3 screenshot reali verificati e `version` allineata a `0.4.0`.
- [x] Verifiche locali (dopo Punto 1, Punto 5 e README): `node --check server/server.js`, `node --check src/utility/regoleMano.js`, `pnpm lint` (0 errori), `pnpm build` superati; 4 smoke test deterministici Punto 1 superati.
  - [x] Smoke test automatico di protezione (avvio server senza env: `testEventsAbilitati === false`, `partita:testDoppia` e `giocatore:testPescaDoppia` inerenti; con `ENABLE_TEST_EVENTS=true`: `testEventsAbilitati === true` ed eventi attivi; `node scripts/dev.mjs --test-events --port 5199`: server abilitato e Vite avviato senza ricevere il flag); `[ ]` smoke test manuale con `pnpm dev` e secondo dispositivo/istanza browser ancora da eseguire.
  - [ ] Aggiornare checklist/changelog in `plan.md` e versione `0.4.1` (o `0.5.0`) se si rilascia la patch di sicurezza prima del merge; commit sul branch e poi merge su `main` **solo su richiesta esplicita dell'utente**.

### Fase 8 — Subito dopo il merge (Priorità 4–6)

#### Punto 4 — Test committati nella repo e script `test` funzionante
- [x] Creata cartella test versionata `tests/` alla root con file `.test.mjs` basati su **`node:test` + `node:assert/strict`** (nessuna nuova dipendenza; `socket.io-client` già in `dependencies`):
  - [x] `tests/helpers/serverTest.mjs`: avvio isolato di `server/server.js` su **porta effimera (`PORT=0`)** + cleanup deterministico dei socket e del processo server.
  - [x] `tests/helpers/preloadRandom.cjs`: PRNG deterministico (`mulberry32`, seed `TEST_SEED=8041`) per i test deterministici senza toccare il codice di produzione.
  - [x] `tests/utility.test.mjs`: test unitari completi su `nuovoMazzo`, `calcolaPunteggio`, `statiGioco`, `regoleMano` (`creaManoVuota`, `puoFareSplit` solo stesso rango, `puoFareDouble`, `puoFareStai`, `puoFareChiama`).
  - [x] `tests/multiplayer.test.mjs`: multi-stanza `4+4+1` (9 client), riutilizzo posto `#2` e numero stanza `#1`, eliminazione stanza vuota, ingresso metà mano con `ATTESA_PROSSIMA_MANO` e `indiceTurno` preservato, nickname (`trim`, max 20, fallback), anti-cheat (`deck` nascosto, carta banco coperta, mosse fuori turno ignorate, `partita:inizia` ignorato in `IN_GIOCO`), disconnessione senza stallo, sabot persistente + rimescolamento a `0`, tutti i 6 esiti e **blocco eventi test di default**.
  - [x] `tests/regole.test.mjs`: con `ENABLE_TEST_EVENTS=true`, Split con 2ª carta differita, re-split (`1 → 2 → 3 → 4`), DAS, blocco Double su 3 carte, assenza assicurazione e **auto-stand a 21** deterministico (seed `8041`).
- [x] Isolamento server per i test: `server/server.js` legge ora `process.env.PORT` (default `3001`) e stampa la porta effettivamente assegnata da `httpServer.address()`, permettendo `PORT=0` senza collisioni con `pnpm dev`.
- [x] Aggiunti gli script `"test": "node --test tests/*.test.mjs"` in `package.json` root e `"test": "node --test ../tests/*.test.mjs"` in `server/package.json` (rimosso il placeholder rotto).
- [x] Verifica: `node --test tests/*.test.mjs` passato **3 volte consecutive** (14/14 test, 6 suite, ~3,5 s per run, 0 hang, 0 processi orfani); `oxlint` (0/0 su 15 file) e `vite build` OK.

#### Punto 5 — Assicurazione: rimozione completata (Opzione A scelta dall'utente)
> L'utente ha scelto **"punto 5 rimuovi"** il 2026-12-28. Rimozione applicata nell'albero di lavoro (**non ancora committata**). L'assicurazione vera tornerà solo insieme a puntate/saldo (task in Fase 11).

- [x] Rimuovere da `server/server.js` l'handler `giocatore:assicurazione`, `gestisciAssicurazione`, i flag `assicurazione` / `assicurazioneDecisa` / `puoAssicurazione` / `assicurata`, il parametro `upcardDealer` in `serializzaGiocatore` e i reset in `avviaMano` / `avviaManoTestDoppia` / `aggiungiGiocatore`. Rimossi anche `partita:testAssicurazione` e `avviaManoTestAssicurazione` (gli altri due eventi test restano e andranno dietro `ENABLE_TEST_EVENTS` al punto 2).
- [x] Rimuovere da `src/App.jsx` `assicurazione()`, `puoAssicurazione`, il pulsante Assicurazione e `forzaAssicurazioneTest` / pulsante Test Assicurazione, e da `src/App.css` gli stili `.insurance-btn` e `.test-insurance-btn`.
- [x] Aggiornare `plan.md` (checklist, struttura dati, tabella eventi, backlog Fase 11) e le regole progetto (allora `GEMINI.md`, ora `AGENTS.md` locale: regola BJ naturale del banco, specificando che l'assicurazione non va reintrodotta finché non esiste un vero sistema di puntate e saldo).
- [x] Verifica post-rimozione: `node --check server/server.js`, `pnpm lint` (0 errori) e `pnpm build` passati; smoke test Socket.io temporaneo (2 client su porta `3001`, poi eliminato) conferma assenza dei campi assicurazione nel payload, inerzia di `giocatore:assicurazione` / `partita:testAssicurazione` e completamento regolare di una mano fino a `FINE_MANO`.

#### Punto 6 — Riconnessione (refresh non fa perdere posto/mano) e timer di turno anti-AFK
- [ ] **Sessione persistente lato client:** generare una volta un token univoco (es. `crypto.randomUUID()`) salvato in `localStorage` (`blackjack:sessionId`) e inviarlo nell'handshake Socket.io (`io({ auth: { sessionId, nickname } })` in `src/App.jsx`), invece di identificare il giocatore solo tramite `socket.id`.
- [ ] **Identità giocatore separata dal socket sul server:** aggiungere `sessionId` stabile a `giocatore` (mantenendo `id`/`socketId` corrente per l'invio diretto e `socketAStanza`), con ricerca per `sessionId` in `aggiungiGiocatore`/riconnessione:
  - Se `sessionId` già presente in una stanza e il giocatore risulta disconnesso (o rientra): riassociare il nuovo `socket.id`, `socket.join(stanza.id)`, ripristinare il giocatore nella **stessa stanza e stesso posto** con **le sue `mani` e `indiceManoAttiva` intatti** (anche a metà mano), senza creare una seconda postazione né duplicare il giocatore.
  - Se era il suo turno, mantenere `indiceTurno` sul giocatore riconnesso (aggiornando il riferimento socket per i controlli in `ottieniTurnoValido` e `gestisciImpostaNome`).
- [ ] **Grace period sul disconnect invece di `rimuoviGiocatore` immediato:** su `disconnect`, marcare `giocatore.connesso = false` e avviare un timer di grazia (es. **45 s**, costante configurabile `TEMPO_RICONNESSIONE_MS`) prima di rimuovere davvero il posto; annullare il timer se il giocatore si riconnette. Mantenere viva la stanza finché contiene giocatori connessi **o** in grace period; rimuovere la stanza solo quando non resta nessuno. Allo scadere del grace period, eseguire l'attuale logica di rimozione/riallineamento `indiceTurno` (`rimuoviGiocatore`).
  - Durante l'assenza del giocatore di turno, il timer di turno (sotto) continua a garantire che il tavolo non resti bloccato oltre il tempo massimo di mossa.
- [ ] **Timer di turno lato server (anti-AFK):**
  - Costanti configurabili (es. `TURNO_TIMEOUT_MS = 30000`) e handle timer per stanza (`turnoTimer`) ripulito in ogni cambio fase/mano, distruzione stanza e disconnessione.
  - Avvio/reset del timer all'inizio di ogni nuova mano giocata (`avanzaTurno`, `avanzaManoOTurno`, `finalizzaAvvioMano`, dopo `gestisciSplit` quando resta sulla stessa mano, ecc.) e dopo **ogni azione valida** che lascia il turno sullo stesso giocatore.
  - Esporre `turnoScadeAlle` (timestamp ms) e/o `turnoDurataMs` in `costruisciStatoTavolo` così il client mostra un countdown sincronizzato con il server (niente timer puramente client-side).
  - **Azione automatica allo scadere:** se la mano attiva ha `IN_CORSO` → applica `Stai` automatico se `puoFareStai(mano)` (e punteggio `<= 21`), altrimenti forza la pesca dell'eventuale carta mancante post-split e chiudi in `STAI` (mai lasciare il tavolo fermo). Incrementare un contatore `turniSaltati` per giocatore: dopo N timeout consecutivi (es. 3) o assenza prolungata, rimuovere/segnare AFK il giocatore secondo regola documentata (evitando stanze zombie).
- [ ] **UI (`src/App.jsx`, `src/App.css`):** barra/countdown del tempo residuo sul banner turno; badge `"Riconnessione…"` sulle postazioni con `connesso === false` al posto della sparizione immediata; gestione stato socket `io({ auth })` che rilegge il `sessionId` a ogni riconnessione automatica di Socket.io.
- [ ] **Test (nella suite del punto 4):** refresh/disconnessione e riconnessione con stesso `sessionId` entro il grace period → stesso `posto`, stessa stanza, stesse carte; nuovo `sessionId` → nuovo giocatore con `ATTESA_PROSSIMA_MANO`; scadenza grace period → posto liberato; timeout di turno su AFK → `Stai` automatico e passaggio al giocatore successivo / banco; `clearTimeout` verificato per non lasciare timer attivi a fine test.

### Fase 9 — Quando vuoi metterlo online (Priorità 7–8)

#### Punto 7 — Porta e CORS configurabili con env e server che serve la build del client
- [ ] **Variabili d'ambiente** in `server/server.js` (commentate in italiano):
  - `PORT`: `const port = Number(process.env.PORT) || 3001;` (validare range `1..65535` con fallback sicuro; supportare anche `process.env.HOST`/`0.0.0.0` per il bind in container/cloud).
  - `CORS_ORIGIN`: in sviluppo default permissivo locale/LAN (`origin: true` solo se `NODE_ENV !== "production"` o lista esplicita), in produzione lista separata da virgole (`process.env.CORS_ORIGIN.split(",").map(s => s.trim())`) applicata **sia** a `app.use(cors({ origin }))` **sia** a `new Server(httpServer, { cors: { origin, methods: ["GET", "POST"] } })` (oggi entrambi sono hardcoded `origin: true`).
  - Propagazione di `PORT` al proxy di `vite.config.js` (`target: process.env.VITE_SERVER_URL || \`http://127.0.0.1:${process.env.PORT || 3001}\``) e in `scripts/dev.mjs` così `PORT` personalizzata funziona anche in `pnpm dev`. Documentare `.env.example` (senza segreti) e variabili nel `README.md`.
- [ ] **Build statica servita da Express** (`server/server.js`, attenzione: il progetto usa **Express `^5.3.0`**):
  - Risolvere il percorso di `dist/` rispetto al file server (`fileURLToPath(new URL("../dist", import.meta.url))`), usare `app.use(express.static(distPath))` e una route di fallback SPA compatibile con **Express 5 / path-to-regexp v8** (evitare `app.get("*", ...)` che in Express 5 solleva `Missing parameter name`: usare middleware finale per richieste `GET` che non iniziano con `/socket.io` e accettano HTML → `res.sendFile(path.join(distPath, "index.html"))`).
  - Fallback condizionato a esistenza di `dist/index.html` (`fs.existsSync`), con messaggio chiaro in console se si avvia `pnpm start` senza aver lanciato `pnpm build`.
- [ ] **Script root e comando di produzione:** aggiungere in `package.json` root `"start": "node server/server.js"` (oggi presente solo in `server/package.json` che avvia `server.js` con cwd `server/` — verificare che i path statici funzionino da entrambi) e documentare flusso deploy:
  1. `pnpm install` (+ dipendenze server)
  2. `pnpm build`
  3. `PORT=... CORS_ORIGIN=https://... pnpm start`
  Il client usa già `io()` sulla stessa origine (`src/App.jsx`), quindi build statica e WebSocket condividono dominio e porta senza CORS cross-origin quando serviti dallo stesso server.
- [ ] **Test di verifica:** `pnpm build` + avvio con `PORT` custom → `GET /` restituisce l'`index.html` di `dist/`, asset `/assets/*` serviti correttamente, connessione Socket.io funzionante sulla stessa porta; `CORS_ORIGIN` ristretto blocca origini non in lista in produzione e accetta quella configurata.

#### Punto 8 — Stanze private con codice per giocare con amici
- [ ] **Modello stanze sul server:** estendere `creaStanza` e la struttura `stanza` con `codice` (stringa univoca di **5–6 caratteri alfanumerici maiuscoli non ambigui**, es. esclusi `0/O`, `1/I`, generata con controllo di unicità sulle stanze attive) e `privata: boolean` (più eventualmente `codice` come chiave di ricerca oltre a `id`/`numero`).
- [ ] **Separazione pubbliche/private nel matchmaking:**
  - `trovaOCreaStanzaDisponibile()` (accesso pubblico attuale alla connessione o tramite evento esplicito di matchmaking) deve considerare **solo stanze pubbliche** (`!stanza.privata`): chi non ha un codice non entra mai in una stanza privata.
  - Evitare che un giocatore venga inserito automaticamente in una stanza casuale al solo `connection` se deve prima scegliere "Pubblico / Crea privata / Entra con codice" (decidere flusso: auto-join pubblico come oggi con possibilità di uscire/cambiare stanza, **oppure** ingresso esplicito dopo login nickname — scegliere una UX pulita e documentarla; la seconda evita occupazioni di posti indesiderate e disconnessioni da stanze altrui).
- [ ] **Nuovi eventi Socket.io con ack (callback) o eventi di errore dedicati:**
  - `stanza:creaPrivata` (o `stanza:entra` con payload `{ modalita: "pubblica" | "privata", codice?: string }`): crea stanza privata (o la restituisce al proprietario) e risponde con ack `{ ok: true, codice, stanzaId, numeroStanza }`.
  - `stanza:entra` con `{ codice }`: normalizza input (`trim().toUpperCase()`), valida formato e lunghezza, cerca la stanza; controlla capienza `MAX_GIOCATORI` (salvo rejoin dello stesso `sessionId` del punto 6, che deve sempre rientrare anche se la stanza è piena) e fase tavolo (ingresso a metà mano consentito come `ATTESA_PROSSIMA_MANO`, o regola scelta documentata).
  - Gestione completa del **cambio stanza** lato server: prima di far entrare un socket in un'altra stanza, rimuoverlo/riallinearlo correttamente da quella precedente (`socket.leave(stanzaVecchia.id)`, pulizia `socketAStanza`, gestione turno, eliminazione stanza se vuota o con soli disconnessi oltre grace period) così non riceve più eventi dalla vecchia stanza.
  - Ack/errori leggibili al client: `CODICE_NON_TROVATO` ("Stanza non trovata"), `STANZA_PIENA` ("Stanza piena (4/4)"), `CODICE_NON_VALIDO` ("Codice non valido").
- [ ] **UI client (`src/App.jsx`, `src/App.css`):**
  - Schermata/barra di ingresso con nickname e tre azioni: **Tavolo pubblico**, **Crea stanza privata**, campo input **Codice stanza** + pulsante **Unisciti**.
  - Nell'header, per le stanze private: badge **Codice: `XXXXX`** ben visibile, pulsante **Copia codice** e **Copia link invito** (`${window.location.origin}/?stanza=CODICE`).
  - Supporto query param `?stanza=CODICE` all'apertura del link: precompila il codice e propone/unisce direttamente (con nickname noto o richiesto) dopo essersi connessi; pulizia della query string o mantenimento coerente dopo join riuscito.
  - Messaggi di errore toast/banner non bloccanti che non fanno perdere la connessione socket né la postazione in cui si era già.
- [ ] **Compatibilità con le altre priorità:** stanze private funzionanti con **riconnessione via `sessionId`** (punto 6: se la stanza privata non è ancora eliminata, un amico che aggiorna la pagina rientra senza bisogno di reinserire il codice, oppure tramite codice/link), pulizia stanze vuote e riutilizzo dei codici, anti-cheat invariato (`deck` mai inviato). Test di integrazione dedicati nella suite `pnpm test`.

### Fase 10 — Rifiniture (Priorità 9–10)

#### Punto 9 — Cut card nel sabot invece di rimescolare solo a 0 carte (anche a metà mano)
- [ ] Implementare la **cut card** nel sabot condiviso da 6 mazzi (`server/server.js`):
  - Soglia configurabile, es. penetrazione del **75%** (`SOGLIA_CUT_CARD_RESIDUA = 0.25` → rimescolamento quando restano ~78 carte su 312, anziché attendere `0` carte). Esportare nel payload `sogliaRimescolamento` (o percentuale) se utile alla UI.
  - Controllare il superamento della soglia a **ogni pesca** — quindi **anche a metà mano** — non solo all'inizio mano e non solo a `deck.length === 0`. Gestire il rimescolamento immediato alla pesca successiva una volta scattata la cut card (oppure rimescolamento immediato appena rilevata, mantenendo una regola unica chiara e commentata che non alteri carte già distribuite nelle mani dei giocatori/banco: le carte già estratte restano in mano, si rigenera e rimescola il mazzo da cui pescare).
  - Aggiornare tutti i punti che oggi controllano solo `deck.length === 0`: `pescaCarta`, `estraiCartaPerValore`, `preparaProssimaCartaPerValore` (e unificare il controllo in un helper unico `assicuraSabotDisponibile(stanza)` o `gestisciCutCard(stanza)` per non duplicare la logica — principio DRY già citato nel codice).
  - `avvisoTavolo` chiaro per il tavolo (es. `Cut card raggiunta: rimescolati 6 nuovi mazzi (312 carte).`) e reset/aggiornamento coerente di `numeroCarteMazzo` e `totaleCarteSabot`.
- [ ] Aggiornare le regole fisse che oggi impongono il rimescolamento **solo** a `0` carte: la riga in `plan.md` (Sezione 1) e la regola **Sabot** in `AGENTS.md`, più le voci `[x]` della Fase 2 che citano `deck.length === 0`.
- [ ] **Test (suite `pnpm test`):** simulare un sabot vicino alla cut card (es. tramite evento test dietro `ENABLE_TEST_EVENTS=true` o modulo/factory server controllabile) e verificare che il rimescolamento avvenga **alla soglia anche a metà mano**, che nessuna pesca fallisca, che le carte già nelle mani non vengano toccate e che con soglia alta non si rimescoli prematuramente prima del tempo.

#### Punto 10 — Split Assi da casinò, `VisualizzaMano` componente vero, nickname a fine digitazione
- [ ] **10a. Split di Assi con regole da casinò:**
  - Regole target: quando una coppia di **Assi** viene splittata (`A/A`), a ciascuna mano splittata viene distribuita **una sola carta aggiuntiva** e la mano si chiude **automaticamente** (auto-stand / passaggio immediato alla mano successiva, senza possibilità di Chiamare, Stai manuale superfluo, Double o nuove decisioni sulla stessa mano).
  - Eccezione standard casinò: **re-split di Assi consentito solo se la seconda carta distribuita è un altro Asso** (`A/A` di nuovo). (Se si preferisce vietare del tutto il re-split di Assi, renderlo esplicito e uniforme tra client e server — default piano: re-split consentito solo su Asso, con limite massimo mani documentato o re-split illimitato coerente con `plan.md`.)
  - Un `21` ottenuto con Asso splittato + carta da 10 **non** è Blackjack naturale (`daSplit: true` già garantisce il confronto come 21 normale, verificare che non venga marcato `BLACKJACK` in `finalizzaAvvioMano` o nelle chiusure automatiche).
  - Coerenza DAS: niente Double su mano da Asso splittato anche se la regola generale DAS è attiva (`puoFareDouble` deve escludere mani che provengono da split di Assi, es. flag `assoSplittato: true` sulla mano o controllo sul rango della prima carta + `daSplit`).
  - Modifiche mirate: `src/utility/regoleMano.js` (`puoFareDouble`, nuovo helper `puoFareChiama`/`puoDividereAsso` condiviso client/server), `server/server.js` (`gestisciSplit` deve rilevare che la coppia originaria era di Assi e impostare `assoSplittato: true`, `assicuraSecondaCartaMano`/`avanzaManoOTurno` chiude subito la mano non-Asso dopo la 2ª carta e avanza in automatico senza restituire un turno cliccabile), `serializzaGiocatore` (`puoChiama` false, `puoDouble` false, `puoSplit` solo se le 2 carte sono entrambe Assi), `src/App.jsx` (pulsanti disabilitati coerentemente con i flag server).
  - Test dedicati nella suite `pnpm test` + aggiornamento `plan.md` e `AGENTS.md` (regola Split oggi dichiara re-split illimitato e pesca/azioni libere anche sugli Assi).
- [ ] **10b. `VisualizzaMano` come componente React vero:**
  - Stato attuale: `src/components/hand.jsx` esporta `export default function VisualizzaMano(mano, nascondiPrimaCarta)` e `src/App.jsx` la invoca come semplice funzione (`VisualizzaMano(dealerHand, nascondiCartaBanco)` riga ~297 e `VisualizzaMano(mano.carte, false)` riga ~385) dentro `<div className="cards-row">`.
  - Refactoring: firma componente standard `export default function VisualizzaMano({ mano = [], nascondiPrimaCarta = false })` che restituisce il frammento/lista di elementi (o un wrapper `<div className="cards-row">` se si sposta anche il contenitore, scegliendo una sola convenzione e aggiornando entrambi i call site senza duplicare classi CSS).
  - Utilizzo JSX nei punti di chiamata: `<VisualizzaMano mano={dealerHand} nascondiPrimaCarta={nascondiCartaBanco} />` e `<VisualizzaMano mano={mano.carte} nascondiPrimaCarta={false} />`.
  - Verifica: chiavi `key` stabili sugli elementi figli, docblock JSDoc aggiornato per `props` (`@param {{mano?: Array<{card: string, value: number}>, nascondiPrimaCarta?: boolean}} props`), commenti in italiano, nessun cambiamento visivo/regressione CSS, `oxlint` e `vite build` puliti.
- [ ] **10c. Nickname inviato solo a fine digitazione (non a ogni tasto):**
  - Stato attuale: `cambiaNickname` in `src/App.jsx` chiama `socket.emit('giocatore:impostaNome', valore)` dentro `onChange` (`src/App.jsx` riga ~263), quindi a ogni battuta parte un evento di rete e un broadcast `tavolo:aggiornato` a tutta la stanza (con nomi intermedi troncati).
  - Refactoring:
    - `onChange` aggiorna **solo** lo state locale `nickname` (e opzionalmente `localStorage`) senza emettere al server.
    - Invio a `socket.emit('giocatore:impostaNome', nomeFinale)` **solo a fine digitazione**: su `onBlur` (uscita dal campo) e su pressione di `Invio` (preferibilmente avvolgendo l'`input` in un `<form onSubmit={...}>` con `evento.preventDefault()` + blur o invio diretto, che funziona anche su tastiera mobile).
    - Evitare emit duplicati: tenere un riferimento all'ultimo nickname inviato al server (`useRef`) e inviare su blur/submit solo se il valore normalizzato è diverso da quello già inviato (attenzione a non inviare stringhe vuote inutili se il server fa fallback su `Giocatore <posto>`: comportamento accettato o ripristino del nome precedente nel campo — documentare il comportamento scelto).
    - Mantenere l'invio del nickname salvato alla `connect` (già presente in `gestisciConnessione` in `src/App.jsx`), integrandolo con il riferimento `ultimoNomeInviatoRef` così dopo riconnessione viene riapplicato una sola volta.
    - Nel campo mostrare eventualmente un piccolo feedback "premi Invio o esci dal campo per salvare" o indicatore nome applicato (opzionale, sobrio).

### Fase 11 — Backlog futuro (fuori dalle 10 priorità concordate)
- [ ] Sistema completo puntate, saldo fiche iniziale e pagamento vincite (`3:2` Blackjack naturale, `2×` Double, push `1:1`, puntata aggiuntiva per Split che impegnano saldo) — prerequisito per la reintroduzione dell'assicurazione vera (rimossa al punto 5).
  - [ ] **Rimuovere (o proteggere dietro `ENABLE_TEST_EVENTS=true`) l'evento server fisso `partita:inizia`**, oggi mantenuto attivo solo per consentire alla suite `tests/` di avviare le mani senza attendere il timer automatico di 60 s.
- [ ] **Assicurazione vera da casinò (solo dopo il sistema puntate/saldo, mai prima):**
  - Nuova fase tavolo dedicata `ASSICURAZIONE` (prima dei turni giocatore) quando `dealerHand[1]` (upcard) è un Asso e almeno un giocatore ha puntata eleggibile: **offerta simultanea a tutti i giocatori eleggibili** (non a turno) con risposta esplicita `giocatore:assicurazione` con `{ accetta: boolean }` (o ack/evento equivalente documentato).
  - Costo = **metà della puntata** addebitato subito dal saldo (rifiuto se saldo insufficiente); timer breve (es. `ASSICURAZIONE_TIMEOUT_MS = 15000`) integrato col timer del punto 6, con risposta predefinita **rifiuta** allo scadere per evitare stalli.
  - Risoluzione alla rivelazione della hole card: se il banco ha **Blackjack naturale** paga l'assicurazione **`2:1`** (verificando il saldo netto complessivo con puntata persa = pari, secondo convenzione contabile documentata e commentata), altrimenti l'assicurazione è persa e la mano prosegue normalmente.
  - Test unitari e di integrazione su saldo, pagamenti `2:1`, saldo insufficiente e timeout.
- [ ] Test E2E visivo automatizzato nel browser multi-scheda (es. Playwright) una volta stabilizzati riconnessione, timer e stanze private.
- [x] Split solo per rango identico (`10/10`, `J/J`, `Q/Q`, `K/K`, `A/A`) anziché pari valore (`10/J/Q/K`): **implementato in `0.4.0`** (`puoFareSplit` + `estraiRango`).
- [x] Nickname personalizzato scelto dal giocatore: **implementato in `0.4.0`** (campo nell'header + `giocatore:impostaNome`, persistenza in `localStorage`); ottimizzazione invio a fine digitazione nel **punto 10c**.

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
// In `serializzaGiocatore` ogni mano visibile espone i flag `puoChiama` (calcolaPunteggio < 21),
// `puoStai`, `puoSplit`, `puoDouble` e `attendeCartaDopoSplit` valorizzati correttamente solo
// sulla mano attiva del giocatore di turno. `testEventsAbilitati` indica se ENABLE_TEST_EVENTS=true.
```

### 3.2 Eventi Socket.io

| Evento | Direzione | Descrizione |
| :--- | :--- | :--- |
| `tavolo:aggiornato` | Server → Stanza | Stato completo filtrato (`stanzaId`, `numeroStanza`, `maxGiocatori`, `giocatori` con `mani[]`, `puoChiama`, `puoStai`, `puoSplit`, `puoDouble`, `attendeCartaDopoSplit`, `carteBanco`, `punteggioBanco`, `indiceTurno`, `faseTavolo`, `numeroCarteMazzo`, `totaleCarteSabot`, `mazziInGioco`, `avvisoTavolo`, `prossimaManoAlle`, `testEventsAbilitati`). |
| `partita:inizia` | Client → Server | Avvia una nuova mano se la stanza è in `ATTESA_GIOCATORI` o `FINE_MANO` e c'è almeno 1 giocatore. Non azzera il sabot. |
| `giocatore:chiama` | Client → Server | Pesca 1 carta per la mano attiva del giocatore di turno (rifiutato se `!puoFareChiama`); a `21` auto-`STAI`, oltre `21` → `PLAYER_SBALLATO`, poi avanza (`avanzaManoOTurno`). *(Punto 1.)* |
| `giocatore:sta` | Client → Server | Chiude la mano attiva con `STAI` (richiede almeno 2 carte) e avanza alla mano/turno successivo. |
| `giocatore:raddoppia` | Client → Server | Double (2×) sulle prime 2 carte (anche dopo Split): pesca 1 sola carta, chiude la mano (`PLAYER_SBALLATO` o `STAI`) e avanza. |
| `giocatore:split` | Client → Server | Divide una coppia di **stesso rango** (`10/10`, `J/J`, `Q/Q`, `K/K`, `A/A`) in due mani da **1 sola carta ciascuna** (`daSplit: true`): la mano in gioco pesca subito la 2ª carta e può agire (Chiama/Stai/Double/Split se possibile); le altre mani pescano la 2ª carta solo quando entrano in turno, con re-split illimitato. |
| `giocatore:impostaNome` | Client → Server | Imposta/aggiorna il nickname del giocatore (trim, max 20 caratteri, fallback `Giocatore <posto>`) e ritrasmette lo stato della stanza. *(Oggi emesso dal client a ogni tasto: da inviare solo a fine digitazione — punto 10c.)* |
| `partita:testDoppia` | Client → Server | *(Test)* Avvia una mano forzando una coppia reale dal sabot per il giocatore richiedente e preparando fino a 3 carte uguali in cima al sabot per incatenare più Split. **Registrato solo con `ENABLE_TEST_EVENTS=true` (punto 2).** |
| `giocatore:testPescaDoppia` | Client → Server | *(Test)* Su mano attiva splittata da 1 sola carta, pesca dal sabot una seconda carta dello stesso valore per testare split incatenati ulteriori. **Registrato solo con `ENABLE_TEST_EVENTS=true` (punto 2).** |

### 3.2 bis Eventi e campi pianificati dalla roadmap (non ancora nel codice)
> Da spostare nella tabella principale / struttura dati man mano che vengono implementati (regola `AGENTS.md`).

| Evento / Campo | Direzione | Priorità | Descrizione prevista |
| :--- | :--- | :--- | :--- |
| `sessionId` in `io({ auth: { sessionId } })` e campo `giocatore.connesso` | Client ↔ Server | Punto 6 | Identità persistente tra refresh (oltre `socket.id`) per riagganciare posto e mani; presenza in grace period prima di liberare il posto. |
| `turnoScadeAlle`, `turnoDurataMs` (in `tavolo:aggiornato`) | Server → Stanza | Punto 6 | Scadenza timestamp del turno corrente per countdown lato client sincronizzato con il timer server anti-AFK. |
| `stanza:creaPrivata` | Client → Server (con ack) | Punto 8 | Crea una stanza privata con `codice` univoco e vi sposta il richiedente; ack `{ ok, codice, stanzaId, numeroStanza }`. |
| `stanza:entra` | Client → Server (con ack) | Punto 8 | Entra in stanza (`{ codice }` per privata, o modalità pubblica); ack `{ ok, ... }` o `{ ok: false, errore }` con motivo leggibile. |

### 3.2 ter Variabili d'ambiente previste

| Variabile | Default | Stato | Scopo |
| :--- | :--- | :--- | :--- |
| `ENABLE_TEST_EVENTS` | assente / spento (solo `"true"` esatto abilita) | **Implementato (punto 2)** | Abilita gli eventi test `partita:testDoppia` e `giocatore:testPescaDoppia` **solo** in locale (`pnpm dev -- --test-events` o `$env:ENABLE_TEST_EVENTS="true"; pnpm dev`). Da non impostare in produzione. |
| `PORT` | `3001` | **Punto 7 — deploy online** | Porta HTTP + Socket.io del server Node. |
| `CORS_ORIGIN` | dev: permissivo locale/LAN; prod: lista da env | **Punto 7 — deploy online** | Origini consentite per CORS HTTP e Socket.io (es. `https://mio-dominio.it,https://www.mio-dominio.it`). |

### 3.3 Note Operative Locali / LAN
- **Avvio:** `pnpm dev` dalla root avvia insieme server (`3001`) e Vite (`5173`). Dopo modifiche a `server/server.js`, riavviare sempre `pnpm dev` (`Ctrl+C`, poi `pnpm dev`).
- **Accesso da altri dispositivi:** aprire `http://<IP-WiFi>:5173` (con `http://`, non `https://`). Sulla rete `VIP-NET 2` (`192.168.179.x`, gateway FRITZ!Box) verificare di non essere sulla **rete Ospiti** (che isola i client tra loro) e impostare il profilo Windows su **Rete privata**. In alternativa, testare tramite hotspot del telefono.

---

## 4. Changelog

### [Non rilasciato — Rimozione pulsante "Nuova Mano", timer 60s e pulizia carte dopo 10s] - 2026-12-28
- **`server/server.js`:** aggiunte costanti `DURATA_MOSTRA_CARTE_FINE_MANO_MS = 10000` e `DURATA_TIMER_NUOVA_MANO_MS = 60000`, campo `prossimaManoAlle` in `tavolo:aggiornato`, e helper `annullaTimerStanza()`, `pulisciCarteTavolo()`, `avviaTimerProssimaMano()`.
  - All'ingresso del primo giocatore in stanza vuota parte il countdown automatico di 60 s.
  - A `FINE_MANO` le carte restano visibili 10 s, poi vengono ripulite (`ATTESA_GIOCATORI`, `dealerHand = []`) così il timer compare al posto della mano del banco; allo scadere dei 60 s la mano parte automaticamente.
  - Timer sempre annullati in `avviaMano`, `avviaManoTestDoppia` e `rimuoviGiocatore` (stanza vuota).
- **`src/App.jsx` e `src/App.css`:** rimosso il pulsante `Nuova Mano` / `Distribuisci Carte` (e la funzione `nuovaPartita` inutilizzata); aggiunto countdown sincronizzato (`prossimaManoAlle`) visualizzato al posto della mano del banco (`.dealer-countdown`).
- **Criticità nota:** l'evento server `partita:inizia` è stato mantenuto attivo per permettere ai test di integrazione (`tests/`) di avviare le mani senza attendere 60 s; in futuro (insieme al sistema puntate) andrà rimosso o protetto dietro `ENABLE_TEST_EVENTS`.
- **Verifiche:** `node --check server/server.js`, `oxlint` (0/0), `vite build` e `node --test tests/*.test.mjs` (14/14 passati). Modifiche lasciate **non committate**.

### [Non rilasciato — Punto 4 completato: suite di test versionata in `tests/`] - 2026-12-28
- **Commit e push su GitHub (`ea5c3e8`):** pubblicati su `origin/test-multiplayer` i Punti 1, 2, 3 e 5 (inclusi `README.md`, 3 screenshot verificati in `docs/screenshots/`, rimozione intenzionale di `GEMINI.md` e `suggerimenti/multiplayer/`).
- **Supporto porta effimera (`server/server.js`):** lettura di `process.env.PORT` (default `3001`) e log della porta effettiva assegnata dal sistema operativo, così i test possono avviare istanze isolate con `PORT=0` senza interferire con `pnpm dev`.
- **Nuova suite `tests/` (`node:test` + `node:assert/strict`):** creati `tests/helpers/serverTest.mjs`, `tests/helpers/preloadRandom.cjs`, `tests/utility.test.mjs`, `tests/multiplayer.test.mjs` e `tests/regole.test.mjs` (tutte le funzioni commentate in italiano).
- **Script `test`:** aggiunto `"test": "node --test tests/*.test.mjs"` in `package.json` root e aggiornato `server/package.json` per delegare a `../tests/*.test.mjs` (rimosso il placeholder rotto). Aggiornato `README.md` con il comando `pnpm test`.
- **Verifiche:** `node --check` su `server/server.js` e helper, `oxlint` (0/0 su 15 file), `vite build` OK; **3 run consecutive** di `node --test tests/*.test.mjs` superate (**14/14 test passati**, 6 suite, ~3,5 s per run, 0 processi orfani). Modifiche lasciate **non committate**. **Prossimo punto:** Punto 6 (riconnessione con `sessionId` + grace period e timer di turno anti-AFK).

### [Non rilasciato — Punto 3 completato: screenshot verificati e integrati nel README] - 2026-12-28
- **Ispezionati i 3 screenshot** in `docs/screenshots/`: `tavolo-iniziale.png` e `partita-in-corso-split.png` validi; **`fine-mano.png` risultava errato** (catturato durante il turno di `Giocatore 4`, con prima carta banco ancora coperta e punteggio `?`).
- **Rigenerato `docs/screenshots/fine-mano.png`** (1280×1346) con 4 giocatori reali (`Alice` con Split risolto, `Marco`, `Giulia`, `Giocatore 4 TU`), Chrome headless + 3 bot Socket.io su porta isolata (`3094`/`5194`): ora mostra il banco svelato (`2♦ Q♦ 8♦`, punteggio `20`), gli esiti finali su tutte e 5 le mani e il pulsante `NUOVA MANO`.
- **Aggiornato `README.md`:** inserita sezione `## Anteprima` con i 3 screenshot (`docs/screenshots/...`), nota trasparente sull'uso di `--test-events` negli scatti e frase finale della roadmap allineata al completamento dei Punti 1, 2 e 3.
- **Criticità segnalate (non modificate in questo punto):** `suggerimenti/multiplayer/*.md` risultano cancellati nell'albero di lavoro (da confermare se intenzionale prima del commit); gli screenshot mostrano il pulsante `TEST DOPPIA` (catturati con `--test-events`); con Split attivo su `Alice`, la griglia a 4 colonne manda `Giocatore 4` su una seconda riga (lieve debito estetico CSS).
- **Verifiche:** `node --check server/server.js`, `node --check scripts/dev.mjs`, `oxlint` (0/0), `vite build` OK; `.gitignore` non esclude `docs/screenshots/`. Modifiche lasciate **non committate**. **Prossimo punto:** Punto 4 (suite di test versionata in repo).

### [Non rilasciato — ripristino baseline e metodo punto-per-punto] - 2026-12-28
- **Decisione operativa dell'utente:** procedere **obbligatoriamente un punto alla volta**, chiudendo e verificando ciascun punto (checklist + changelog + test) prima di iniziare il successivo.
- Ripristinato `server/server.js` alla baseline verificata `94e53b6` e riapplicati solo i **Punti 1, 2 e 5** già collaudati (auto-stand a 21 e confronto con BJ banco, `ENABLE_TEST_EVENTS` / `testEventsAbilitati`, rimozione assicurazione, guard `dealerHand[1] ?? { card: "", value: 0 }`), annullando la riscrittura monolitica che aveva accorpato più punti e aveva introdotto un import rotto (`estraiRango` non esportato).
- Verifiche: `node --check server/server.js`, `pnpm lint` (0 errori), `pnpm build` OK; 2 smoke test Socket.io deterministici (preload PRNG `mulberry32` con seed `8041`, script temporanei in Temp poi eliminati): default spento → `testEventsAbilitati === false`, assenza campi assicurazione, inerzia di `partita:testDoppia` / `giocatore:assicurazione`, hole card coperta, Chiama a 21 → auto-`STAI` e `SCONFITTA` finale vs BJ naturale banco; `ENABLE_TEST_EVENTS=true` → `testEventsAbilitati === true` e `partita:testDoppia` operativo. Modifiche lasciate **non committate**.

### [Non rilasciato — Punto 2, revisione completa e fix difensivi] - 2026-12-28
- **Punto 2 completato (Opzione A consigliata, modifica diretta: nessun file `.patch` fornito):** gli eventi test `partita:testDoppia` e `giocatore:testPescaDoppia` sono **spenti di default** e registrati solo quando `process.env.ENABLE_TEST_EVENTS === "true"`, con guard difensivo anche dentro `avviaManoTestDoppia` e `gestisciTestPescaDoppia`; `costruisciStatoTavolo` espone il booleano `testEventsAbilitati`.
- `src/App.jsx`: stato `testEventsAbilitati` (default `false`) e pulsante **Test Doppia / Test: Prepara Doppia** renderizzato solo quando il server lo abilita. `README.md`: sezione sicurezza riscritta in positivo con le istruzioni di attivazione locale; `plan.md`: checklist, struttura dati 3.1, tabelle 3.2/3.2 ter, checkpoint e riferimento `AGENTS.md` ai file pubblici corretto (link rotto rimosso dal README perché `AGENTS.md` è escluso da Git).
- `scripts/dev.mjs`: nuovo flag locale `--test-events` che imposta `ENABLE_TEST_EVENTS=true` **solo** sul processo server senza inoltrarlo a Vite; `avviaProcesso` accetta variabili d'ambiente aggiuntive.
- **Fix difensivi emersi dalla revisione complete dell'app:** `src/App.jsx` → `puoChiama` fail-closed (`?? false`) e flag `puoChiama`/`puoStai`/`attendeCartaDopoSplit` aggiunti al fallback `ottieniManiGiocatore`; `if (socket.connected) gestisciConnessione()` dopo la registrazione dei listener per inviare il nickname salvato anche se il socket è già connesso al mount (race con `StrictMode`); `server/server.js` → guard `stanza.dealerHand[1] ?? { card: "", value: 0 }` in `costruisciStatoTavolo`.
- **Verifiche:** `node --check server/server.js`, `node --check scripts/dev.mjs`, `pnpm lint` (0 errori), `pnpm build` OK; 3 smoke test automatici (script temporanei in Temp poi eliminati): default senza env → `testEventsAbilitati === false` e inerzia di `partita:testDoppia` / `giocatore:testPescaDoppia`; `ENABLE_TEST_EVENTS=true` → `testEventsAbilitati === true` ed eventi attivi; `node scripts/dev.mjs --test-events --port 5199` → server abilitato e flag non inoltrato a Vite.
- **Criticità ancora aperte (esposte nella revisione, non risolte qui):** Punto 3 screenshot reali in `docs/screenshots/` mancanti; Punto 4 nessuna suite di test versionata né script `test` (`server/package.json` ha ancora il placeholder rotto); Punto 6 identità legata a `socket.id` e nessun timer anti-AFK; Punto 7 porta/CORS hardcoded e nessun serving di `dist/`; Punti 8–10 e `VisualizzaMano` ancora come funzione; `index.html` con `lang="en"`/titolo placeholder, asset/CSS template non usati, nickname inviato a ogni tasto (Punto 10c), `indiceTurno` basato su indice d'array, nessun ack di errore/rate limiting/graceful shutdown. Modifiche lasciate **non committate**; smoke test manuale multi-scheda ancora da eseguire.

### [Non rilasciato — auto-stand 21, README e regola locale, Punti 1 e 3] - 2026-12-28
- **Punto 1 completato (confermato dall'utente):** ogni 21 non naturale (Chiama, Double, 2ª carta automatica post-split, anche A+figura) va in **auto-`STAI`** e avanza il turno; il Blackjack naturale resta solo sulle 2 carte iniziali non da split. Il **BJ naturale del banco non chiude la mano in anticipo**: la mano resta giocabile e la `SCONFITTA` delle mani `STAI` non naturali è assegnata solo al confronto finale in `eseguiTurnoBanco` (BJ giocatore vs BJ banco resta `PAREGGIO`).
- `src/utility/regoleMano.js`: aggiunta `puoFareChiama(mano)` (`calcolaPunteggio(mano.carte) < 21`).
- `server/server.js`: `serializzaGiocatore` espone `puoChiama`; `gestisciChiamaCarta` valida `puoFareChiama` e chiude a 21/sballo; `assicuraSecondaCartaMano` chiude la 2ª carta post-split a 21/sballo; `avanzaTurno`, `avanzaManoOTurno` (loop `while`), `gestisciSplit` e `rimuoviGiocatore` propagano la cascata senza doppi avanzamenti/broadcast; `eseguiTurnoBanco` applica `SCONFITTA` vs BJ naturale banco.
- `src/App.jsx`: pulsante **Chiama Carta** `disabled={!puoChiama}`.
- **Punto 3 parziale:** `README.md` riscritto in italiano (panoramica, regole, installazione/LAN, struttura, protocollo Socket.io, criticità nota sugli eventi test ancora pubblici in attesa del punto 2); `package.json` root e `server/package.json` allineati a `"version": "0.4.0"` (con descrizione reale per il server). Restano da catturare gli screenshot reali in `docs/screenshots/`.
- **Regola progetto locale:** creato `AGENTS.md` (aggiorna/controlla sempre `plan.md` con checklist e changelog, esegui sempre test prima di convalidare, esponi criticità, commenta sempre il codice) **escluso da Git tramite `.git/info/exclude`**, e **rimosso `GEMINI.md`**; tutti i riferimenti in `plan.md` aggiornati.
- Verifiche: `node --check server/server.js`, `node --check src/utility/regoleMano.js`, `pnpm lint`, `pnpm build` OK; 4 smoke test Socket.io deterministici (preload con `Math.random` pilotato, script temporaneo in Temp eliminato) superati. Modifiche lasciate **non committate**; resta il **Punto 2** (eventi test dietro `ENABLE_TEST_EVENTS=true`).

### [Non rilasciato — rimozione assicurazione, Punto 5] - 2026-12-28
- **Rimossa completamente l'assicurazione (Opzione A scelta dall'utente: "punto 5 rimuovi")**, essendo un semplice flag senza puntate né pagamenti `2:1` e offerto solo al giocatore di turno invece che simultaneamente a tutti. Non verrà reintrodotta finché non esisterà un vero sistema di puntate/saldo (specifiche future annotate nel backlog Fase 11).
- `server/server.js`: rimossi handler `giocatore:assicurazione` e `partita:testAssicurazione`, funzioni `gestisciAssicurazione` e `avviaManoTestAssicurazione`, flag/campi `assicurazione`, `assicurazioneDecisa`, `puoAssicurazione`, `assicurata` e parametro `upcardDealer` da `serializzaGiocatore` / `costruisciStatoTavolo` / `aggiungiGiocatore` / `avviaMano` / `avviaManoTestDoppia` / azioni di gioco. Restano `partita:testDoppia` e `giocatore:testPescaDoppia` (ambito aggiornato del punto 2).
- `src/App.jsx`: rimossi `assicurazione()`, `forzaAssicurazioneTest()`, `puoAssicurazione`, pulsante **Assicurazione** e pulsante **Test Assicurazione**. `src/App.css`: rimossi gli stili `.insurance-btn` e `.test-insurance-btn` (mantenuto `.test-btn`).
- Regole progetto (allora `GEMINI.md`, poi rimosso e sostituito da `AGENTS.md` locale non committato): aggiornata la regola sul BJ naturale del banco e assicurazione; `plan.md` allineato su checklist Fasi 3–4 e 7–8, struttura dati 3.1, tabella eventi 3.2 (righe assicurazione eliminate perché non più presenti nel codice), variabili 3.2 ter e backlog Fase 11.
- Verifiche eseguite: `node --check server/server.js` OK, `pnpm lint` OK, `pnpm build` OK, smoke test Socket.io ad-hoc (2 client, porta `3001`, script temporaneo eliminato dopo l'esecuzione) OK.
- Modifiche lasciate **non committate**. Al momento di questa voce i punti 1 e 2 non erano ancora implementati (l'utente aveva chiesto di discuterli insieme prima del codice); il **Punto 1 è stato successivamente completato** nella voce seguente, il **Punto 2 resta aperto**.

### [Non rilasciato — aggiornamento piano] - 2026-12-28
- Riorganizzata la checklist e il backlog di `plan.md` secondo le **10 priorità concordate** dall'utente, ordinate in blocchi:
  - **Fase 7 (Prima del merge su `main`):** 1) auto-stand a 21 lato server, 2) eventi test/cheat spenti di default e riattivabili solo in locale con `ENABLE_TEST_EVENTS=true` — **entrambi da applicare con `git apply` dalla patch già pronta (non da riscrivere); file `.patch` non trovato nel workspace, segnalato come blocco in attesa dell'input dell'utente** — e 3) riscrittura `README.md` multiplayer con screenshot reali e allineamento `package.json` `"version"` da `0.0.0` a `0.4.0` (più controllo `server/package.json`).
  - **Fase 8 (Subito dopo):** 4) test unitari e di integrazione Socket.io salvati nella repo (`node:test`) con script `"test"` funzionante e isolamento porta/cleanup; 5) assicurazione vera (puntate, saldo, offerta simultanea a tutti e pagamento `2:1`) **oppure** rimozione completa finché non c'è economia — marcata come **decisione utente pendente** (Opzione A consigliata come step rapido); 6) riconnessione trasparente al refresh tramite `sessionId` persistente + grace period sul posto/mano e timer di turno lato server anti-AFK con countdown client.
  - **Fase 9 (Deploy online):** 7) `PORT` e `CORS_ORIGIN` da variabili d'ambiente (Express + Socket.io + proxy Vite), build `dist/` servita da Express con fallback SPA compatibile Express 5 e script `start` root; 8) stanze private con codice univoco, creazione/join con ack ed errori, separazione dal matchmaking pubblico, gestione pulita del cambio stanza e link/codice copiabili in UI.
  - **Fase 10 (Rifiniture):** 9) cut card nel sabot con rimescolamento al raggiungimento della soglia anche a metà mano (invece che solo a `0` carte, con aggiornamento coerente di `AGENTS.md`); 10a) Split di Assi da casinò (1 sola carta e auto-stand, no Double/hit, re-split solo su Asso, 21 non naturale), 10b) `VisualizzaMano` convertito da chiamata funzione a vero componente JSX con props, 10c) nickname inviato al server solo a fine digitazione (`blur`/`Invio`) invece che a ogni `onChange`.
- Annotate le voci già spuntate delle Fasi 1–6 che descrivono comportamenti attuali da far evolvere (sabot solo a `0`, disconnessioni con rimozione immediata, CORS `origin: true`, pulsanti test pubblici, assicurazione solo flag, test eseguiti solo come script ad-hoc non committati).
- Corretto l'header di stato: `0.4.0` risulta già committato e pushato su `origin/test-multiplayer` al commit `94e53b6` (rimossi i vecchi riferimenti "in attesa di commit/push" e "`140cacc` ultimo pushato").
- Aggiunte sottosezioni informative per i campi/eventi e le variabili d'ambiente pianificati; la tabella eventi principale continua a riflettere il codice attualmente presente. Nessuna modifica al codice applicativa eseguita in questa sessione.

### [0.4.0] - 2026-12-21
- **Fix flusso Split (UX/turni):** `gestisciSplit` in `server/server.js` divide la coppia in due mani da **1 sola carta**; la mano in gioco **pesca subito automaticamente la 2ª carta** e può quindi **Chiama / Stai / Double / Split** se la mano lo permette. Le altre mani derivate dallo split **non pescano** la carta aggiuntiva finché non entrano in gioco (la 2ª carta viene pescata automaticamente solo al proprio turno, una mano alla volta).
- **Blocco `Stai` post-split:** aggiunta `puoFareStai()` in `src/utility/regoleMano.js` e validazione server/client (`puoStai`, `attendeCartaDopoSplit`) che impedisce `Stai`, `Double` e `Split` finché la mano ha 1 sola carta.
- **Bottone Test Doppia:** aggiunti `partita:testDoppia`, `giocatore:testPescaDoppia`, `estraiCartaPerValore()`, `scegliValorePerTestDoppia()` e `avviaManoTestDoppia()` sul server + pulsante `Test Doppia` / `Test: Carta Doppia` in `App.jsx` (stile `.test-btn` in `App.css`) per forzare coppie reali dal sabot e incatenare più Split consecutivi.
- **Split su rango identico:** `puoFareSplit()` in `src/utility/regoleMano.js` ora confronta il rango (`estraiRango()`), consentendo lo Split solo su `10/10`, `J/J`, `Q/Q`, `K/K`, `A/A` e bloccando i misti di pari valore (`K/Q`, `10/J`).
- **BJ naturale del banco non rivelato all'avvio:** rimossa la chiusura immediata della mano in `finalizzaAvvioMano`; la partita resta sempre giocabile (anche con 21 del banco) e il confronto avviene a fine turno banco (BJ giocatore vs BJ naturale banco = pareggio). Aggiunta offerta **Assicurazione** (`puoAssicurazione`, evento `giocatore:assicurazione`, pulsante UI) solo quando l'upcard del banco è un Asso e il giocatore è alla prima decisione iniziale; aggiunto tasto **Test Assicurazione** (`partita:testAssicurazione`) che forza l'Asso come **seconda carta** (upcard visibile) + carta coperta casuale, mantenendo la prima carta coperta.
- **Nickname personalizzato:** campo `Nickname` nell'header di `src/App.jsx` con persistenza in `localStorage` e riapplicazione a ogni (ri)connessione; nuovo handler `giocatore:impostaNome` / `gestisciImpostaNome()` / `normalizzaNomeGiocatore()` in `server/server.js` (trim, max 20 caratteri, fallback `Giocatore <posto>`) + stile `.nickname-field` in `App.css`.
- Aggiornati checklist, architettura dati, tabella eventi Socket.io e changelog in `plan.md`; regole piano allora in `GEMINI.md` (oggi `AGENTS.md` locale). *Verificato con `node --check`, `oxlint` (0/0), `vite build` e test su porta separata (`Test Assicurazione` → `[🂠, A♠]` con `puoAssicurazione: true`; split rango identico); test visivi multi-scheda confermati.* *(Committato e pushato nel commit `94e53b6` su `origin/test-multiplayer`.)*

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
