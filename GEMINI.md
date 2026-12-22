---
description: Regole fisse del progetto Blackjack Multiplayer e obbligo di aggiornamento continuo di plan.md (checklist e changelog).
---

# Regole del Progetto — Blackjack Multiplayer

Quando lavori in questo repository (`blackjack`), rispetta sempre le seguenti regole:

1. **Piano e Checklist (`plan.md`) sempre aggiornati:**
   - Prima di iniziare modifiche rilevanti, consulta `plan.md` per allinearti allo stato attuale del progetto.
   - Al termine di ogni modifica o fix, aggiorna **sia la checklist operativa** (spunte `[x]` / `[ ]`, riga versione e stato) **sia il changelog** in `plan.md`, oltre alla tabella degli eventi Socket.io e all'architettura se sono cambiati.
   - Non ridurre mai `plan.md` a un semplice changelog: mantienilo un piano vivo con fasi, checklist e backlog.

2. **Architettura e Logica di Base:**
   - Mantieni la logica base del Blackjack e le utility condivise in `src/utility/` (`nuovoMazzo.js`, `calcolaPunteggio.js`, `statiGioco.js`, `regoleMano.js`).
   - Mantieni l'architettura **Express + HTTP + Socket.io** lato server (`server/server.js`) e **React + Vite + `socket.io-client`** lato client (`src/`).
   - Avvio unificato locale/LAN tramite `pnpm dev` (`scripts/dev.mjs`) + proxy Vite `/socket.io` verso `http://127.0.0.1:3001` e `io()` sulla stessa origine.

3. **Regole di Gioco e Sicurezza:**
   - **Stanze:** massimo **4 giocatori per stanza** (`MAX_GIOCATORI = 4`); dal 5° giocatore si crea una nuova stanza. Quando tutti i giocatori abbandonano una stanza, la stanza viene eliminata subito e la numerazione riutilizza sempre il numero più basso libero (`trovaNumeroStanzaLibero`).
   - **Sabot:** **6 mazzi (312 carte)** persistenti tra una mano e l'altra; si rigenera/rimescola solo quando le carte terminano (`deck.length === 0`).
   - **Split:** da casinò, con **re-split illimitato**, consentito **solo per coppie di stesso rango** (`10/10`, `J/J`, `Q/Q`, `K/K`, `A/A`), non per misti di pari valore (`K/Q`, `10/J`). Quando si splitta, **solo la mano attiva** pesca automaticamente la 2ª carta per essere giocata subito; le altre mani restano con **1 sola carta** finché la mano precedente non termina, e pescano la loro 2ª carta **automaticamente** al momento in cui entra il loro turno. `Stai`, `Double` e `Split` sono bloccati finché la mano ha solo 1 carta. Le mani da Split hanno `daSplit: true` (un `21` post-split non è Blackjack naturale).
   - **Double (2×):** **esclusivamente** con esattamente **2 carte** nella mano non ancora raddoppiata (mai cliccabile con 3+ carte), consentito anche dopo Split (DAS); pesca esattamente 1 carta, chiude la mano (`PLAYER_SBALLATO` o `STAI`) e avanza il turno.
   - **BJ naturale del banco e Assicurazione:** il Blackjack del banco **non viene rivelato né chiuso all'avvio**; la mano resta sempre giocabile e il confronto avviene a fine turno banco (BJ giocatore vs BJ naturale banco = pareggio). L'**Assicurazione** è offerta solo con upcard del banco = Asso (`dealerHand[1]`) alla prima decisione ed è attualmente un flag senza pagamento economico.
   - **Nickname:** il giocatore può scegliere il proprio nickname (`giocatore:impostaNome`, trim, max 20 caratteri, fallback `Giocatore <posto>`), persistito in `localStorage` e riapplicato a ogni connessione.
   - **Anti-cheat:** il `deck` non viene mai inviato ai client; la prima carta del banco resta coperta (`🂠` / punteggio `"?"`) finché la mano non termina; ogni azione è validata lato server sul turno e sulla mano attiva.

4. **Qualità del Codice e Verifica:**
   - **Ogni funzione** (nuova o modificata) deve essere commentata in italiano (scopo, parametri, valore di ritorno/effetti).
   - Dopo modifiche al codice, verifica almeno sintassi server (`node --check server/server.js`), lint (`oxlint`), build (`vite build`) e test mirati sulle modifiche effettuate.
   - Quando modifichi `server/server.js`, ricorda all'utente di riavviare `pnpm dev` (`Ctrl+C`, poi `pnpm dev`) perché Node non fa hot-reload.
