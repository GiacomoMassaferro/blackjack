// 1. IMPORT DELLE DIPENDENZE
import express from "express";          // Framework web minimale per Node.js
import { Server } from "socket.io";     // Gestore dei canali WebSocket bidirezionali
import cors from "cors";                // Permette a domini/porte diverse di comunicare (React -> Node)
import { createServer } from "http";    // Server HTTP nativo di Node (necessario a Socket.io)
import fs from "node:fs";               // Controllo esistenza della build statica dist/
import path from "node:path";           // Gestione sicura dei percorsi cross-platform
import { fileURLToPath } from "node:url"; // Risoluzione di dist/ rispetto a server/server.js
import calcolaPunteggio from "../src/utility/calcolaPunteggio.js";
import nuovoMazzo from "../src/utility/nuovoMazzo.js";
import { creaManoVuota, puoFareSplit, puoFareDouble, puoFareStai, puoFareChiama } from "../src/utility/regoleMano.js";
import { STATO_GIOCO, FASE_TAVOLO } from "../src/utility/statiGioco.js";

/**
 * Valida e restituisce la porta HTTP del server letta da `process.env.PORT`.
 * Consente `0` per i test su porta effimera e usa `3001` come fallback sicuro.
 *
 * @param {string | undefined} rawPort - Valore grezzo di `process.env.PORT`.
 * @returns {number} Porta valida in `[0, 65535]`.
 */
function risolviPorta(rawPort) {
    if (rawPort === undefined || rawPort.trim() === "") return 3001;
    const parsed = Number(rawPort);
    if (Number.isInteger(parsed) && parsed >= 0 && parsed <= 65535) {
        return parsed;
    }
    return 3001;
}

/**
 * Costruisce la policy CORS condivisa tra Express e Socket.io.
 * Se `CORS_ORIGIN` è valorizzata usa una lista esplicita separata da virgole;
 * altrimenti in sviluppo resta permissiva per locale/LAN e in produzione blocca cross-origin.
 *
 * @param {string | undefined} rawOrigins - Valore grezzo di `process.env.CORS_ORIGIN`.
 * @param {string | undefined} nodeEnv - Valore di `process.env.NODE_ENV`.
 * @returns {boolean | string[]} Policy `origin` compatibile con `cors` e Socket.io.
 */
function risolviCorsOrigin(rawOrigins, nodeEnv) {
    if (typeof rawOrigins === "string" && rawOrigins.trim().length > 0) {
        return rawOrigins
            .split(",")
            .map((voce) => voce.trim())
            .filter(Boolean);
    }
    return nodeEnv === "production" ? false : true;
}

// 2. CONFIGURAZIONE DELL'APPLICAZIONE E COSTANTI DI GIOCO
const app = express();
const port = risolviPorta(process.env.PORT);
const corsOrigin = risolviCorsOrigin(process.env.CORS_ORIGIN, process.env.NODE_ENV);
const distDir = fileURLToPath(new URL("../dist", import.meta.url));
const indexHtmlPath = path.join(distDir, "index.html");
const hasDistBuild = fs.existsSync(indexHtmlPath);
const MAX_GIOCATORI = 4;                         // Ogni 4 giocatori viene creata automaticamente una nuova stanza
const NUMERO_MAZZI = 6;                          // Numero di mazzi nel sabot condiviso
const TOTALE_CARTE_SABOT = NUMERO_MAZZI * 52;    // 312 carte totali per sabot
const DURATA_MOSTRA_CARTE_FINE_MANO_MS = 10000;  // Le carte restano visibili 10 s dopo la fine della mano
const DURATA_TIMER_NUOVA_MANO_MS = 60000;        // Countdown automatico di 60 s per l'inizio della nuova mano
const TURNO_TIMEOUT_MS = 10000;                  // 10 s per ogni click/azione del giocatore di turno
const TEMPO_RICONNESSIONE_MS = Number(process.env.TEMPO_RICONNESSIONE_MS) || 30000; // 30 s di grazia per rientrare dopo disconnessione
// Solo il valore stringa esatto "true" abilita gli eventi test/cheat (punto 2: spenti di default)
const TEST_EVENTS_ABILITATI = process.env.ENABLE_TEST_EVENTS === "true";

// MEMORIA DELLE STANZE IN CORSO:
// stanze: associa stanzaId (es. "stanza-1") allo stato condiviso del tavolo
// socketAStanza: associa ogni socket.id al relativo stanzaId per accesso rapido
const stanze = new Map();
const socketAStanza = new Map();

// Abilita CORS coerente per le richieste HTTP di Express
app.use(cors({ origin: corsOrigin, methods: ["GET", "POST"] }));

// Serve la build statica di produzione (`dist/`) con fallback SPA compatibile con Express 5
if (hasDistBuild) {
    app.use(express.static(distDir));
    app.use((req, res, next) => {
        if (req.method !== "GET" || req.path.startsWith("/socket.io")) {
            next();
            return;
        }
        res.sendFile(indexHtmlPath);
    });
} else if (process.env.NODE_ENV === "production") {
    console.warn("Attenzione: dist/index.html non trovato. Esegui `pnpm build` prima di `pnpm start`.");
}

// Creiamo il server HTTP incapsulando Express
const httpServer = createServer(app);

// Creiamo l'istanza di Socket.io agganciandola al server HTTP con la stessa policy CORS di Express
const io = new Server(httpServer, {
    cors: {
        origin: corsOrigin,
        methods: ["GET", "POST"]
    }
});

// 3. FUNZIONI HELPER DI GESTIONE STANZE E SABOT

/**
 * Individua il più piccolo numero di stanza libero partendo da 1.
 * Evita che il numero di stanza cresca all'infinito quando i giocatori aggiornano la pagina
 * o dopo l'eliminazione di stanze rimaste vuote.
 *
 * @returns {number} Il primo numero intero positivo non utilizzato da alcuna stanza attiva.
 */
function trovaNumeroStanzaLibero() {
    const numeriOccupati = new Set();
    for (const stanza of stanze.values()) {
        numeriOccupati.add(stanza.numero);
    }
    let numero = 1;
    while (numeriOccupati.has(numero)) {
        numero += 1;
    }
    return numero;
}

/**
 * Crea una nuova stanza da gioco condivisa con un sabot iniziale da 6 mazzi.
 * La stanza viene registrata nella Map globale delle stanze attive con il numero più basso libero.
 *
 * @returns {object} Il nuovo oggetto stanza appena creato.
 */
function creaStanza() {
    const numero = trovaNumeroStanzaLibero();
    const id = `stanza-${numero}`;

    const nuovaStanza = {
        id,
        numero,
        deck: nuovoMazzo(NUMERO_MAZZI),
        mazziInGioco: NUMERO_MAZZI,
        dealerHand: [],
        giocatori: [],
        indiceTurno: -1,
        faseTavolo: FASE_TAVOLO.ATTESA_GIOCATORI,
        avvisoTavolo: null,
        prossimaManoAlle: null,
        timerPuliziaTavolo: null,
        timerProssimaMano: null,
        turnoScadeAlle: null,
        timerTurno: null
    };

    stanze.set(id, nuovaStanza);
    return nuovaStanza;
}

/**
 * Cerca la prima stanza esistente con almeno un posto libero (meno di 4 giocatori).
 * Se tutte le stanze sono piene o non ce ne sono ancora, ne crea una nuova.
 *
 * @returns {object} Una stanza pronta ad accogliere il nuovo giocatore.
 */
function trovaOCreaStanzaDisponibile() {
    for (const stanza of stanze.values()) {
        if (stanza.giocatori.length < MAX_GIOCATORI) {
            return stanza;
        }
    }
    return creaStanza();
}

/**
 * Individua il primo numero di sedia disponibile nella stanza (da 1 a MAX_GIOCATORI).
 *
 * @param {object} stanza - Stanza in cui inserire il giocatore.
 * @returns {number} Numero di postazione assegnato.
 */
function assegnaPostoLibero(stanza) {
    const postiOccupati = new Set(stanza.giocatori.map((giocatore) => giocatore.posto));
    for (let posto = 1; posto <= MAX_GIOCATORI; posto++) {
        if (!postiOccupati.has(posto)) {
            return posto;
        }
    }
    return stanza.giocatori.length + 1;
}

/**
 * Estrae una carta dal sabot condiviso della stanza.
 * Il sabot non viene azzerato tra una mano e l'altra: viene rigenerato con 6 nuovi mazzi
 * esclusivamente quando non rimangono più carte da pescare.
 *
 * @param {object} stanza - Stanza da cui estrarre la carta.
 * @returns {{card: string, value: number}} Carta pescata dal sabot.
 */
function pescaCarta(stanza) {
    if (stanza.deck.length === 0) {
        stanza.deck = nuovoMazzo(NUMERO_MAZZI);
        stanza.avvisoTavolo = `Sabot esaurito: rimescolati ${NUMERO_MAZZI} nuovi mazzi (${TOTALE_CARTE_SABOT} carte).`;
    }
    return stanza.deck.pop();
}

/**
 * Estrae dal sabot della stanza una carta con uno specifico valore numerico.
 * Mantiene coerente il sabot da 6 mazzi rimuovendo la carta reale trovata;
 * se il valore non è più presente nel sabot residuo, rimescola un nuovo sabot o effettua pesca normale.
 * Usata esclusivamente per il bottone di test delle doppie.
 *
 * @param {object} stanza - Stanza da cui estrarre la carta.
 * @param {number} valoreTarget - Valore numerico richiesto (es. 8).
 * @returns {{card: string, value: number}} Carta estratta con il valore richiesto (o pesca normale di ripiego).
 */
function estraiCartaPerValore(stanza, valoreTarget) {
    if (stanza.deck.length === 0) {
        stanza.deck = nuovoMazzo(NUMERO_MAZZI);
        stanza.avvisoTavolo = `Sabot esaurito: rimescolati ${NUMERO_MAZZI} nuovi mazzi (${TOTALE_CARTE_SABOT} carte).`;
    }

    const indice = stanza.deck.findIndex((carta) => carta.value === valoreTarget);
    if (indice !== -1) {
        return stanza.deck.splice(indice, 1)[0];
    }

    return pescaCarta(stanza);
}

/**
 * Individua un valore di carta che compare almeno `quantitaMinima` volte nel sabot residuo.
 * Usata per il test delle doppie in modo da prelevare sempre coppie reali dal sabot.
 *
 * @param {object} stanza - Stanza di gioco.
 * @param {number} [valorePreferito=8] - Valore preferenziale per il test (predefinito: 8).
 * @param {number} [quantitaMinima=2] - Numero minimo di copie richieste.
 * @returns {number} Valore disponibile nel sabot.
 */
function scegliValorePerTestDoppia(stanza, valorePreferito = 8, quantitaMinima = 2) {
    const conteggi = new Map();
    for (const carta of stanza.deck) {
        conteggi.set(carta.value, (conteggi.get(carta.value) ?? 0) + 1);
    }

    if ((conteggi.get(valorePreferito) ?? 0) >= quantitaMinima) {
        return valorePreferito;
    }

    for (const [valore, totale] of conteggi.entries()) {
        if (totale >= quantitaMinima) {
            return valore;
        }
    }

    return valorePreferito;
}

// 4. FUNZIONI HELPER ANTI-CHEAT E TRASMISSIONE DATI (PRINCIPIO DRY)

/**
 * Serializza una singola postazione giocatore includendo tutte le sue mani (incluse quelle da Split)
 * e i flag server-side `puoChiama`, `puoSplit` e `puoDouble` validi solo per la mano attiva del giocatore di turno.
 *
 * @param {object} giocatore - Giocatore memorizzato nella stanza.
 * @param {boolean} isGiocatoreDiTurno - Indica se il giocatore ha attualmente la parola.
 * @returns {object} Dati sicuri e completi del giocatore per il client.
 */
function serializzaGiocatore(giocatore, isGiocatoreDiTurno) {
    const maniVisibili = giocatore.mani.map((mano, indiceMano) => {
        const isManoAttiva =
            isGiocatoreDiTurno &&
            indiceMano === giocatore.indiceManoAttiva &&
            mano.stato === STATO_GIOCO.IN_CORSO;

        return {
            carte: mano.carte,
            punteggio: calcolaPunteggio(mano.carte),
            stato: mano.stato,
            raddoppiata: mano.raddoppiata,
            daSplit: mano.daSplit,
            puoChiama: isManoAttiva && puoFareChiama(mano),
            puoStai: isManoAttiva && puoFareStai(mano),
            puoSplit: isManoAttiva && puoFareSplit(mano.carte),
            puoDouble: isManoAttiva && puoFareDouble(mano),
            attendeCartaDopoSplit: isManoAttiva && mano.daSplit && mano.carte.length === 1
        };
    });

    const manoRiferimento =
        maniVisibili[giocatore.indiceManoAttiva] ?? maniVisibili[0] ?? creaManoVuota(STATO_GIOCO.ATTESA_PROSSIMA_MANO);

    return {
        id: giocatore.id,
        posto: giocatore.posto,
        nome: giocatore.nome,
        connesso: giocatore.connesso !== false,
        indiceManoAttiva: giocatore.indiceManoAttiva,
        mani: maniVisibili,
        // Campi di comodo/retrocompatibilità riferiti alla mano attiva (o alla prima mano)
        playerHand: manoRiferimento.carte,
        punteggio: manoRiferimento.punteggio,
        stato: manoRiferimento.stato
    };
}

/**
 * Costruisce il pacchetto di stato del tavolo sicuro per l'invio ai client.
 * Nasconde la prima carta del banco durante la mano in corso ed esclude l'array del sabot.
 *
 * @param {object} stanza - Stanza di cui serializzare lo stato.
 * @returns {object} Stato filtrato pronto per l'evento Socket.io `tavolo:aggiornato`.
 */
function costruisciStatoTavolo(stanza) {
    const nascondiCartaBanco =
        stanza.faseTavolo === FASE_TAVOLO.IN_GIOCO ||
        stanza.faseTavolo === FASE_TAVOLO.TURNO_BANCO;

    // Filtro carte banco: durante la mano la prima carta (hole card) resta coperta, la seconda (upcard) è visibile
    let carteBancoVisibili = [];
    if (stanza.dealerHand.length > 0) {
        carteBancoVisibili = nascondiCartaBanco
            ? [{ card: "🂠", value: 0 }, stanza.dealerHand[1] ?? { card: "", value: 0 }]
            : stanza.dealerHand;
    }

    // Filtro punteggio banco: "?" finché la prima carta è coperta, altrimenti totale reale
    let punteggioBancoVisibile = 0;
    if (stanza.dealerHand.length > 0) {
        punteggioBancoVisibile = nascondiCartaBanco
            ? "?"
            : calcolaPunteggio(stanza.dealerHand);
    }

    // Le carte degli altri giocatori sono pubbliche nel Blackjack reale
    const giocatoriVisibili = stanza.giocatori.map((giocatore, index) => {
        const isGiocatoreDiTurno =
            stanza.faseTavolo === FASE_TAVOLO.IN_GIOCO && stanza.indiceTurno === index;
        return serializzaGiocatore(giocatore, isGiocatoreDiTurno);
    });

    return {
        stanzaId: stanza.id,
        numeroStanza: stanza.numero,
        maxGiocatori: MAX_GIOCATORI,
        giocatori: giocatoriVisibili,
        carteBanco: carteBancoVisibili,
        punteggioBanco: punteggioBancoVisibile,
        indiceTurno: stanza.indiceTurno,
        faseTavolo: stanza.faseTavolo,
        numeroCarteMazzo: stanza.deck.length,
        totaleCarteSabot: TOTALE_CARTE_SABOT,
        mazziInGioco: stanza.mazziInGioco,
        avvisoTavolo: stanza.avvisoTavolo,
        prossimaManoAlle: stanza.prossimaManoAlle,
        prossimaManoDurataMs: DURATA_TIMER_NUOVA_MANO_MS,
        turnoScadeAlle: stanza.turnoScadeAlle,
        turnoDurataMs: TURNO_TIMEOUT_MS,
        testEventsAbilitati: TEST_EVENTS_ABILITATI
    };
}

function annullaTimerTurno(stanza) {
    if (stanza.timerTurno) {
        clearTimeout(stanza.timerTurno);
        stanza.timerTurno = null;
    }
    stanza.turnoScadeAlle = null;
}

/**
 * Avvia o resetta il timer di turno da 10 secondi per il giocatore attualmente di turno.
 * Allo scadere forza in automatico "Stai" sulla mano attiva e avanza il turno.
 *
 * @param {object} stanza - Stanza in gioco.
 */
function avviaTimerTurno(stanza) {
    annullaTimerTurno(stanza);
    if (stanza.faseTavolo !== FASE_TAVOLO.IN_GIOCO) return;

    const giocatoreAttivo = stanza.giocatori[stanza.indiceTurno];
    if (!giocatoreAttivo) return;
    const manoAttiva = giocatoreAttivo.mani[giocatoreAttivo.indiceManoAttiva];
    if (!manoAttiva || manoAttiva.stato !== STATO_GIOCO.IN_CORSO) return;

    stanza.turnoScadeAlle = Date.now() + TURNO_TIMEOUT_MS;
    stanza.timerTurno = setTimeout(() => {
        stanza.timerTurno = null;
        stanza.turnoScadeAlle = null;
        if (stanza.faseTavolo !== FASE_TAVOLO.IN_GIOCO) return;

        const g = stanza.giocatori[stanza.indiceTurno];
        if (!g) return;
        const m = g.mani[g.indiceManoAttiva];
        if (!m || m.stato !== STATO_GIOCO.IN_CORSO) return;

        // Caso difensivo post-split: se ha 1 sola carta completa la mano prima di chiuderla
        if (m.carte.length === 1) {
            m.carte.push(pescaCarta(stanza));
            m.punteggio = calcolaPunteggio(m.carte);
            m.stato = m.punteggio > 21 ? STATO_GIOCO.PLAYER_SBALLATO : STATO_GIOCO.STAI;
        } else {
            m.stato = STATO_GIOCO.STAI;
        }

        avanzaManoOTurno(stanza);
        if (stanza.faseTavolo === FASE_TAVOLO.IN_GIOCO) {
            avviaTimerTurno(stanza);
        }
        inviaStatoTavolo(stanza);
    }, TURNO_TIMEOUT_MS);
    stanza.timerTurno.unref?.();
}

/**
 * Annulla eventuali timer attivi di pulizia tavolo, avvio nuova mano e turno.
 *
 * @param {object} stanza - Stanza di cui ripulire i timer.
 */
function annullaTimerStanza(stanza) {
    if (stanza.timerPuliziaTavolo) {
        clearTimeout(stanza.timerPuliziaTavolo);
        stanza.timerPuliziaTavolo = null;
    }
    if (stanza.timerProssimaMano) {
        clearTimeout(stanza.timerProssimaMano);
        stanza.timerProssimaMano = null;
    }
    stanza.prossimaManoAlle = null;
    annullaTimerTurno(stanza);
}

/**
 * Ripulisce le carte dal tavolo dopo la fine della mano, riportando la stanza
 * in `ATTESA_GIOCATORI` così che il timer per la nuova mano compaia al posto del banco.
 *
 * @param {object} stanza - Stanza da ripulire.
 */
function pulisciCarteTavolo(stanza) {
    if (stanza.faseTavolo !== FASE_TAVOLO.FINE_MANO) return;
    stanza.dealerHand = [];
    for (const giocatore of stanza.giocatori) {
        giocatore.mani = [creaManoVuota(STATO_GIOCO.ATTESA_PROSSIMA_MANO)];
        giocatore.indiceManoAttiva = -1;
    }
    stanza.faseTavolo = FASE_TAVOLO.ATTESA_GIOCATORI;
    inviaStatoTavolo(stanza);
}

/**
 * Pianifica l'avvio automatico della prossima mano dopo 60 secondi.
 * Se viene chiamato al termine di una mano (`conPuliziaCarte = true`), programma anche
 * la sparizione delle carte dal tavolo dopo 10 secondi.
 *
 * @param {object} stanza - Stanza su cui avviare il countdown.
 * @param {boolean} [conPuliziaCarte=false] - Se true, rimuove le carte dopo 10 s.
 */
function avviaTimerProssimaMano(stanza, conPuliziaCarte = false) {
    annullaTimerStanza(stanza);
    if (stanza.giocatori.length === 0) return;

    stanza.prossimaManoAlle = Date.now() + DURATA_TIMER_NUOVA_MANO_MS;

    if (conPuliziaCarte) {
        stanza.timerPuliziaTavolo = setTimeout(() => {
            stanza.timerPuliziaTavolo = null;
            pulisciCarteTavolo(stanza);
        }, DURATA_MOSTRA_CARTE_FINE_MANO_MS);
        stanza.timerPuliziaTavolo.unref?.();
    }

    stanza.timerProssimaMano = setTimeout(() => {
        stanza.timerProssimaMano = null;
        stanza.prossimaManoAlle = null;
        if (stanza.giocatori.length > 0) {
            avviaMano(stanza);
        }
    }, DURATA_TIMER_NUOVA_MANO_MS);
    stanza.timerProssimaMano.unref?.();
}

/**
 * Trasmette lo stato aggiornato e filtrato del tavolo a tutti i client connessi nella stanza.
 *
 * @param {object} stanza - Stanza destinataria dell'aggiornamento.
 */
function inviaStatoTavolo(stanza) {
    io.to(stanza.id).emit("tavolo:aggiornato", costruisciStatoTavolo(stanza));
}

// 5. MACCHINA DEI TURNI E LOGICA DI PARTITA (CON SUPPORTO MANI MULTIPLE / SPLIT)

/**
 * Cerca l'indice della prossima mano ancora attiva (`IN_CORSO`) di un giocatore.
 *
 * @param {object} giocatore - Giocatore di cui controllare le mani.
 * @param {number} indicePartenza - Indice iniziale da cui avviare la ricerca.
 * @returns {number} Indice della mano attiva, oppure -1 se il giocatore ha concluso tutte le mani.
 */
function trovaProssimaManoAttiva(giocatore, indicePartenza) {
    for (let i = indicePartenza; i < giocatore.mani.length; i++) {
        if (giocatore.mani[i].stato === STATO_GIOCO.IN_CORSO) {
            return i;
        }
    }
    return -1;
}

/**
 * Cerca l'indice del prossimo giocatore che possiede almeno una mano ancora attiva (`IN_CORSO`).
 *
 * @param {object} stanza - Stanza in gioco.
 * @param {number} indicePartenza - Indice iniziale da cui avviare la ricerca.
 * @returns {number} Indice del prossimo giocatore attivo, oppure -1 se tutti hanno terminato.
 */
function trovaProssimoGiocatoreAttivo(stanza, indicePartenza) {
    for (let i = indicePartenza; i < stanza.giocatori.length; i++) {
        if (trovaProssimaManoAttiva(stanza.giocatori[i], 0) !== -1) {
            return i;
        }
    }
    return -1;
}

/**
 * Esegue il turno del banco al termine di tutte le mani di tutti i giocatori e assegna
 * il verdetto individuale a ciascuna mano rimasta in gara (`STAI`) o con Blackjack naturale.
 *
 * @param {object} stanza - Stanza di cui concludere la mano.
 */
function eseguiTurnoBanco(stanza) {
    annullaTimerTurno(stanza);
    stanza.faseTavolo = FASE_TAVOLO.TURNO_BANCO;
    stanza.indiceTurno = -1;
    for (const giocatore of stanza.giocatori) {
        giocatore.indiceManoAttiva = -1;
    }

    // Il banco pesca fino ad almeno 17 solo se almeno una mano di un giocatore è in stato "Stai"
    const esistonoManiInGara = stanza.giocatori.some((giocatore) =>
        giocatore.mani.some((mano) => mano.stato === STATO_GIOCO.STAI)
    );

    let punteggioDealer = calcolaPunteggio(stanza.dealerHand);
    if (esistonoManiInGara) {
        while (punteggioDealer < 17) {
            stanza.dealerHand.push(pescaCarta(stanza));
            punteggioDealer = calcolaPunteggio(stanza.dealerHand);
        }
    }

    const dealerHaBlackjackNaturale = stanza.dealerHand.length === 2 && punteggioDealer === 21;

    // Calcolo del verdetto individuale per ogni mano che attende il confronto col banco
    for (const giocatore of stanza.giocatori) {
        for (const mano of giocatore.mani) {
            // Blackjack naturale del giocatore: perde solo contro BJ naturale del banco, altrimenti resta vincente
            if (mano.stato === STATO_GIOCO.BLACKJACK) {
                if (dealerHaBlackjackNaturale) {
                    mano.stato = STATO_GIOCO.PAREGGIO;
                }
                continue;
            }

            if (mano.stato !== STATO_GIOCO.STAI) {
                continue;
            }

            // Il BJ naturale del banco batte qualsiasi 21 non naturale (punto 1: decisione concordata)
            if (dealerHaBlackjackNaturale) {
                mano.stato = STATO_GIOCO.SCONFITTA;
                continue;
            }

            const punteggioMano = calcolaPunteggio(mano.carte);
            if (punteggioDealer > 21) {
                mano.stato = STATO_GIOCO.DEALER_SBALLATO;
            } else if (punteggioDealer > punteggioMano) {
                mano.stato = STATO_GIOCO.SCONFITTA;
            } else if (punteggioDealer < punteggioMano) {
                mano.stato = STATO_GIOCO.VITTORIA;
            } else {
                mano.stato = STATO_GIOCO.PAREGGIO;
            }
        }
    }

    stanza.faseTavolo = FASE_TAVOLO.FINE_MANO;
    avviaTimerProssimaMano(stanza, true);
}

/**
 * Se una mano derivata da uno Split ha una sola carta quando entra nel proprio turno,
 * pesca automaticamente la seconda carta dal sabot condiviso prima di mostrare le opzioni.
 * Chiude subito la mano a 21 (auto-stand, non Blackjack naturale) o oltre 21 (sballo).
 *
 * @param {object} stanza - Stanza in gioco.
 * @param {object} mano - Mano attiva da completare con la seconda carta.
 */
function assicuraSecondaCartaMano(stanza, mano) {
    if (mano && mano.daSplit && mano.carte.length === 1 && mano.stato === STATO_GIOCO.IN_CORSO) {
        mano.carte.push(pescaCarta(stanza));
        mano.punteggio = calcolaPunteggio(mano.carte);
        if (mano.punteggio > 21) {
            mano.stato = STATO_GIOCO.PLAYER_SBALLATO;
        } else if (mano.punteggio === 21) {
            mano.stato = STATO_GIOCO.STAI;
        }
    }
}

/**
 * Avanza il turno al giocatore successivo con almeno una mano attiva.
 * Se non ci sono altri giocatori attivi, passa automaticamente la parola al banco.
 * Se la mano appena attivata si chiude subito, propaga l'avanzamento a cascata.
 *
 * @param {object} stanza - Stanza in gioco.
 */
function avanzaTurno(stanza) {
    const prossimoIndice = trovaProssimoGiocatoreAttivo(stanza, stanza.indiceTurno + 1);
    if (prossimoIndice !== -1) {
        stanza.indiceTurno = prossimoIndice;
        const prossimoGiocatore = stanza.giocatori[prossimoIndice];
        prossimoGiocatore.indiceManoAttiva = trovaProssimaManoAttiva(prossimoGiocatore, 0);
        assicuraSecondaCartaMano(stanza, prossimoGiocatore.mani[prossimoGiocatore.indiceManoAttiva]);
        if (prossimoGiocatore.mani[prossimoGiocatore.indiceManoAttiva].stato !== STATO_GIOCO.IN_CORSO) {
            avanzaManoOTurno(stanza);
        }
    } else {
        eseguiTurnoBanco(stanza);
    }
}

/**
 * Avanza alla successiva mano attiva dello stesso giocatore (es. dopo uno Split),
 * pescando automaticamente la seconda carta della mano appena attivata e saltando
 * le mani che si chiudono subito a 21/sballo. Se il giocatore ha terminato tutte le
 * proprie mani, passa al giocatore successivo o al banco.
 *
 * @param {object} stanza - Stanza in gioco.
 */
function avanzaManoOTurno(stanza) {
    const giocatoreCorrente = stanza.giocatori[stanza.indiceTurno];
    if (!giocatoreCorrente) {
        eseguiTurnoBanco(stanza);
        return;
    }

    let prossimaMano = trovaProssimaManoAttiva(
        giocatoreCorrente,
        giocatoreCorrente.indiceManoAttiva + 1
    );
    while (prossimaMano !== -1) {
        giocatoreCorrente.indiceManoAttiva = prossimaMano;
        assicuraSecondaCartaMano(stanza, giocatoreCorrente.mani[prossimaMano]);
        if (giocatoreCorrente.mani[prossimaMano].stato === STATO_GIOCO.IN_CORSO) {
            return;
        }
        prossimaMano = trovaProssimaManoAttiva(giocatoreCorrente, prossimaMano + 1);
    }
    giocatoreCorrente.indiceManoAttiva = -1;
    avanzaTurno(stanza);
}

/**
 * Conclude la distribuzione iniziale assegnando il primo turno senza rivelare un eventuale
 * Blackjack naturale del banco: la mano resta giocabile e il confronto avviene solo a fine turno banco.
 * Segna i Blackjack naturali dei giocatori (solo se non derivati da Split).
 *
 * @param {object} stanza - Stanza appena distribuita.
 */
function finalizzaAvvioMano(stanza) {
    for (const giocatore of stanza.giocatori) {
        const mano = giocatore.mani[0];
        mano.punteggio = calcolaPunteggio(mano.carte);
        if (mano.punteggio === 21) {
            mano.stato = STATO_GIOCO.BLACKJACK;
            giocatore.indiceManoAttiva = -1;
        }
    }

    // Assegnazione del primo turno al primo giocatore che non ha già fatto Blackjack
    const primoIndiceAttivo = trovaProssimoGiocatoreAttivo(stanza, 0);
    if (primoIndiceAttivo !== -1) {
        stanza.indiceTurno = primoIndiceAttivo;
        const primoGiocatore = stanza.giocatori[primoIndiceAttivo];
        primoGiocatore.indiceManoAttiva = trovaProssimaManoAttiva(primoGiocatore, 0);
        stanza.faseTavolo = FASE_TAVOLO.IN_GIOCO;
        avviaTimerTurno(stanza);
    } else {
        // Se tutti i giocatori hanno fatto Blackjack naturale, svela subito il banco e chiude la mano
        eseguiTurnoBanco(stanza);
    }

    inviaStatoTavolo(stanza);
}

/**
 * Avvia una nuova mano per tutti i giocatori seduti nella stanza senza azzerare il sabot da 6 mazzi.
 * Distribuisce 2 carte a ogni giocatore e 2 al banco, valutando eventuali Blackjack naturali.
 *
 * @param {object} stanza - Stanza in cui distribuire le carte.
 */
function avviaMano(stanza) {
    if (stanza.giocatori.length === 0) return;

    const puoIniziare =
        stanza.faseTavolo === FASE_TAVOLO.ATTESA_GIOCATORI ||
        stanza.faseTavolo === FASE_TAVOLO.FINE_MANO;
    if (!puoIniziare) return;

    // Reset dello stato di mano (il sabot stanza.deck resta invariato!)
    // I giocatori disconnessi durante l'attesa saltano automaticamente questa mano.
    annullaTimerStanza(stanza);
    stanza.avvisoTavolo = null;
    stanza.dealerHand = [];
    let almenoUnConnesso = false;
    for (const giocatore of stanza.giocatori) {
        if (giocatore.connesso === false) {
            giocatore.mani = [creaManoVuota(STATO_GIOCO.ATTESA_PROSSIMA_MANO)];
            giocatore.indiceManoAttiva = -1;
        } else {
            giocatore.mani = [creaManoVuota(STATO_GIOCO.IN_CORSO)];
            giocatore.indiceManoAttiva = 0;
            almenoUnConnesso = true;
        }
    }

    if (!almenoUnConnesso) {
        inviaStatoTavolo(stanza);
        return;
    }

    // Distribuzione iniziale in due giri (stile casinò reale) solo ai giocatori connessi
    for (let giro = 0; giro < 2; giro++) {
        for (const giocatore of stanza.giocatori) {
            if (giocatore.connesso !== false) {
                giocatore.mani[0].carte.push(pescaCarta(stanza));
            }
        }
        stanza.dealerHand.push(pescaCarta(stanza));
    }

    finalizzaAvvioMano(stanza);
}

/**
 * Avvia una mano di test forzando una coppia reale dal sabot per il giocatore richiedente
 * e preparando fino a 3 carte uguali in cima al sabot per poter incatenare più Split di fila.
 *
 * @param {object} stanza - Stanza in cui avviare la mano di test.
 * @param {string} socketId - Identificativo del giocatore che ha premuto il bottone test.
 */
function avviaManoTestDoppia(stanza, socketId) {
    if (!TEST_EVENTS_ABILITATI) return;
    if (stanza.giocatori.length === 0) return;

    const puoIniziare =
        stanza.faseTavolo === FASE_TAVOLO.ATTESA_GIOCATORI ||
        stanza.faseTavolo === FASE_TAVOLO.FINE_MANO;
    if (!puoIniziare) return;

    annullaTimerStanza(stanza);
    stanza.dealerHand = [];
    for (const giocatore of stanza.giocatori) {
        giocatore.mani = [creaManoVuota(STATO_GIOCO.IN_CORSO)];
        giocatore.indiceManoAttiva = 0;
    }

    const valoreTest = scegliValorePerTestDoppia(stanza, 8, 2);

    // Distribuzione iniziale in due giri: al richiedente vengono date due carte dello stesso valore
    for (let giro = 0; giro < 2; giro++) {
        for (const giocatore of stanza.giocatori) {
            const carta =
                giocatore.id === socketId
                    ? estraiCartaPerValore(stanza, valoreTest)
                    : pescaCarta(stanza);
            giocatore.mani[0].carte.push(carta);
        }
        stanza.dealerHand.push(pescaCarta(stanza));
    }

    // Prepara fino a 3 carte uguali in cima al sabot per consentire split incatenati immediati
    for (let i = 0; i < 3; i++) {
        const indiceMatch = stanza.deck.findIndex((carta) => carta.value === valoreTest);
        if (indiceMatch === -1) break;
        const [cartaMatch] = stanza.deck.splice(indiceMatch, 1);
        stanza.deck.push(cartaMatch);
    }

    stanza.avvisoTavolo = `Modalità Test Doppia attiva: coppia di valore ${valoreTest} forzata dal sabot.`;
    finalizzaAvvioMano(stanza);
}

// 6. GESTIONE CONNESSIONI, DISCONNESSIONI E AZIONI DEI GIOCATORI

/**
 * Normalizza e valida un nickname scelto dal giocatore.
 *
 * @param {unknown} nomeRichiesto - Nome inviato dal client.
 * @param {number} posto - Numero di postazione usato come fallback.
 * @returns {string} Nome pulito e sicuro da assegnare al giocatore.
 */
function normalizzaNomeGiocatore(nomeRichiesto, posto) {
    if (typeof nomeRichiesto !== "string") {
        return `Giocatore ${posto}`;
    }
    const nomePulito = nomeRichiesto.trim().slice(0, 20);
    return nomePulito.length > 0 ? nomePulito : `Giocatore ${posto}`;
}

/**
 * Gestisce l'evento `giocatore:impostaNome`: aggiorna il nickname del giocatore nella stanza.
 *
 * @param {string} socketId - Identificativo del socket richiedente.
 * @param {unknown} nomeRichiesto - Nickname richiesto dal client.
 */
function gestisciImpostaNome(socketId, nomeRichiesto) {
    const stanzaId = socketAStanza.get(socketId);
    if (!stanzaId) return;

    const stanza = stanze.get(stanzaId);
    if (!stanza) return;

    const giocatore = stanza.giocatori.find((g) => g.id === socketId);
    if (!giocatore) return;

    giocatore.nome = normalizzaNomeGiocatore(nomeRichiesto, giocatore.posto);
    inviaStatoTavolo(stanza);
}

/**
 * Inserisce un client appena connesso nella prima stanza disponibile (o ne crea una nuova
 * se tutte hanno già 4 giocatori) e notifica l'intero tavolo della stanza.
 *
 * @param {import("socket.io").Socket} socket - Connessione Socket.io del giocatore.
 */
function aggiungiGiocatore(socket) {
    const rawSessionId = socket.handshake?.auth?.sessionId;
    const sessionId =
        typeof rawSessionId === "string" && rawSessionId.trim().length > 0
            ? rawSessionId.trim().slice(0, 64)
            : socket.id;

    // Riconnessione: se lo stesso sessionId è già seduto (entro i 30 s di grazia), riassocia la postazione
    for (const stanza of stanze.values()) {
        const esistente = stanza.giocatori.find((g) => g.sessionId === sessionId);
        if (esistente) {
            if (esistente.timerDisconnessione) {
                clearTimeout(esistente.timerDisconnessione);
                esistente.timerDisconnessione = null;
            }
            socketAStanza.delete(esistente.id);
            esistente.id = socket.id;
            esistente.connesso = true;
            socketAStanza.set(socket.id, stanza.id);
            socket.join(stanza.id);
            console.log(`Giocatore ${esistente.nome} riconnesso a ${stanza.id} (Posto ${esistente.posto})`);
            inviaStatoTavolo(stanza);
            return;
        }
    }

    const stanza = trovaOCreaStanzaDisponibile();
    const posto = assegnaPostoLibero(stanza);

    const nuovoGiocatore = {
        id: socket.id,
        sessionId,
        connesso: true,
        timerDisconnessione: null,
        posto,
        nome: `Giocatore ${posto}`,
        indiceManoAttiva: -1,
        mani: [creaManoVuota(STATO_GIOCO.ATTESA_PROSSIMA_MANO)]
    };

    stanza.giocatori.push(nuovoGiocatore);
    // Mantiene le postazioni ordinate per numero di sedia (1..4)
    stanza.giocatori.sort((a, b) => a.posto - b.posto);

    // Se la stanza ha già una mano in corso, riallinea indiceTurno per via del sort
    if (stanza.faseTavolo === FASE_TAVOLO.IN_GIOCO) {
        const nuovoIndiceInserito = stanza.giocatori.findIndex((g) => g.id === socket.id);
        if (nuovoIndiceInserito <= stanza.indiceTurno) {
            stanza.indiceTurno += 1;
        }
    }

    socketAStanza.set(socket.id, stanza.id);
    socket.join(stanza.id);

    // Se la stanza è in attesa e non ha ancora un countdown attivo, avvia il timer da 60 s
    if (stanza.faseTavolo === FASE_TAVOLO.ATTESA_GIOCATORI && !stanza.prossimaManoAlle) {
        avviaTimerProssimaMano(stanza, false);
    }

    console.log(
        `Giocatore ${socket.id} assegnato a ${stanza.id} (Posto ${posto}, ${stanza.giocatori.length}/${MAX_GIOCATORI})`
    );
    inviaStatoTavolo(stanza);
}

/**
 * Rimuove un giocatore disconnesso dalla sua stanza, libera la sedia e gestisce
 * il riallineamento del turno o la chiusura della stanza se rimane vuota.
 *
 * @param {string} socketId - Identificativo del socket disconnesso.
 */
function rimuoviGiocatoreDefinitivo(stanza, giocatoreId) {
    const indiceRimosso = stanza.giocatori.findIndex((giocatore) => giocatore.id === giocatoreId);
    if (indiceRimosso === -1) return;

    const rimosso = stanza.giocatori[indiceRimosso];
    if (rimosso.timerDisconnessione) {
        clearTimeout(rimosso.timerDisconnessione);
        rimosso.timerDisconnessione = null;
    }

    socketAStanza.delete(giocatoreId);
    stanza.giocatori.splice(indiceRimosso, 1);
    console.log(`Giocatore ${giocatoreId} uscito da ${stanza.id} (${stanza.giocatori.length}/${MAX_GIOCATORI})`);

    // Pulizia della memoria: eliminiamo la stanza e i suoi timer se non ci sono più giocatori
    if (stanza.giocatori.length === 0) {
        annullaTimerStanza(stanza);
        stanze.delete(stanza.id);
        console.log(`Stanza ${stanza.id} eliminata perché vuota.`);
        return;
    }

    // Se una mano era in corso, riallineiamo correttamente l'indice del turno
    if (stanza.faseTavolo === FASE_TAVOLO.IN_GIOCO) {
        if (indiceRimosso < stanza.indiceTurno) {
            stanza.indiceTurno -= 1;
        } else if (indiceRimosso === stanza.indiceTurno) {
            // L'array è scalato a sinistra: cerchiamo il prossimo attivo partendo dallo stesso indice
            const prossimoIndice = trovaProssimoGiocatoreAttivo(stanza, stanza.indiceTurno);
            if (prossimoIndice !== -1) {
                stanza.indiceTurno = prossimoIndice;
                const prossimoGiocatore = stanza.giocatori[prossimoIndice];
                prossimoGiocatore.indiceManoAttiva = trovaProssimaManoAttiva(prossimoGiocatore, 0);
                assicuraSecondaCartaMano(stanza, prossimoGiocatore.mani[prossimoGiocatore.indiceManoAttiva]);
                if (prossimoGiocatore.mani[prossimoGiocatore.indiceManoAttiva].stato !== STATO_GIOCO.IN_CORSO) {
                    avanzaManoOTurno(stanza);
                }
                if (stanza.faseTavolo === FASE_TAVOLO.IN_GIOCO) {
                    avviaTimerTurno(stanza);
                }
            } else {
                eseguiTurnoBanco(stanza);
            }
        }
    }

    inviaStatoTavolo(stanza);
}

/**
 * Avvia il periodo di grazia di 30 secondi alla disconnessione di un giocatore:
 * se non si riconnette con lo stesso `sessionId` entro il limite, viene rimosso definitivamente.
 *
 * @param {string} socketId - Identificativo del socket disconnesso.
 */
function rimuoviGiocatore(socketId) {
    const stanzaId = socketAStanza.get(socketId);
    if (!stanzaId) return;

    socketAStanza.delete(socketId);
    const stanza = stanze.get(stanzaId);
    if (!stanza) return;

    const giocatore = stanza.giocatori.find((g) => g.id === socketId);
    if (!giocatore) return;

    giocatore.connesso = false;
    if (giocatore.timerDisconnessione) {
        clearTimeout(giocatore.timerDisconnessione);
    }

    giocatore.timerDisconnessione = setTimeout(() => {
        giocatore.timerDisconnessione = null;
        if (!giocatore.connesso) {
            rimuoviGiocatoreDefinitivo(stanza, giocatore.id);
        }
    }, TEMPO_RICONNESSIONE_MS);
    giocatore.timerDisconnessione.unref?.();

    inviaStatoTavolo(stanza);
}

/**
 * Recupera stanza, giocatore e mano attiva solo se il socket ha effettivamente il permesso
 * di giocare in questo istante (fase `IN_GIOCO`, turno corrispondente e mano `IN_CORSO`).
 *
 * @param {string} socketId - Identificativo del socket che ha inviato l'azione.
 * @returns {{stanza: object, giocatore: object, mano: object} | null} Contesto valido oppure null.
 */
function ottieniTurnoValido(socketId) {
    const stanzaId = socketAStanza.get(socketId);
    if (!stanzaId) return null;

    const stanza = stanze.get(stanzaId);
    if (!stanza || stanza.faseTavolo !== FASE_TAVOLO.IN_GIOCO) return null;

    const giocatoreAttivo = stanza.giocatori[stanza.indiceTurno];
    if (!giocatoreAttivo || giocatoreAttivo.id !== socketId) return null;

    const manoAttiva = giocatoreAttivo.mani[giocatoreAttivo.indiceManoAttiva];
    if (!manoAttiva || manoAttiva.stato !== STATO_GIOCO.IN_CORSO) return null;

    return { stanza, giocatore: giocatoreAttivo, mano: manoAttiva };
}

/**
 * Gestisce l'evento `giocatore:chiama`: estrae una carta dal sabot condiviso per la mano attiva.
 * A 21 chiude in auto-`STAI` (mai Blackjack naturale), oltre 21 marca `PLAYER_SBALLATO`;
 * in entrambi i casi avanza una sola volta. Rifiuta il Chiama quando non è più lecito pescare.
 *
 * @param {string} socketId - Identificativo del socket richiedente.
 */
function gestisciChiamaCarta(socketId) {
    const contesto = ottieniTurnoValido(socketId);
    if (!contesto) return;

    const { stanza, mano } = contesto;
    if (!puoFareChiama(mano)) return;

    mano.carte.push(pescaCarta(stanza));
    mano.punteggio = calcolaPunteggio(mano.carte);

    if (mano.punteggio > 21) {
        mano.stato = STATO_GIOCO.PLAYER_SBALLATO;
    } else if (mano.punteggio === 21) {
        mano.stato = STATO_GIOCO.STAI;
    } else {
        avviaTimerTurno(stanza);
        inviaStatoTavolo(stanza);
        return;
    }
    avanzaManoOTurno(stanza);
    if (stanza.faseTavolo === FASE_TAVOLO.IN_GIOCO) {
        avviaTimerTurno(stanza);
    }

    inviaStatoTavolo(stanza);
}

/**
 * Gestisce l'evento `giocatore:sta`: chiude il turno della mano attiva lasciandola in attesa
 * del confronto finale con il banco e passa alla mano/turno successivo.
 * Richiede almeno 2 carte nella mano (dopo uno Split bisogna prima pescare la seconda carta).
 *
 * @param {string} socketId - Identificativo del socket richiedente.
 */
function gestisciStai(socketId) {
    const contesto = ottieniTurnoValido(socketId);
    if (!contesto) return;

    const { stanza, mano } = contesto;
    if (!puoFareStai(mano)) return;

    mano.stato = STATO_GIOCO.STAI;
    avanzaManoOTurno(stanza);
    if (stanza.faseTavolo === FASE_TAVOLO.IN_GIOCO) {
        avviaTimerTurno(stanza);
    }

    inviaStatoTavolo(stanza);
}

/**
 * Gestisce l'evento `giocatore:raddoppia` (Double): raddoppia la mano attiva da 2 carte,
 * pesca esattamente 1 carta dal sabot, chiude la mano (sballo o `STAI`) e avanza il turno.
 * Consentito anche dopo uno Split (DAS).
 *
 * @param {string} socketId - Identificativo del socket richiedente.
 */
function gestisciRaddoppia(socketId) {
    const contesto = ottieniTurnoValido(socketId);
    if (!contesto) return;

    const { stanza, mano } = contesto;
    if (!puoFareDouble(mano)) return;

    mano.raddoppiata = true;
    mano.carte.push(pescaCarta(stanza));
    mano.punteggio = calcolaPunteggio(mano.carte);

    if (mano.punteggio > 21) {
        mano.stato = STATO_GIOCO.PLAYER_SBALLATO;
    } else {
        mano.stato = STATO_GIOCO.STAI;
    }

    avanzaManoOTurno(stanza);
    if (stanza.faseTavolo === FASE_TAVOLO.IN_GIOCO) {
        avviaTimerTurno(stanza);
    }
    inviaStatoTavolo(stanza);
}

/**
 * Sposta in cima al sabot una carta reale dello stesso valore indicato, così che
 * la prossima pesca automatica (dopo Split o su Chiama Carta) formi una coppia.
 *
 * @param {object} stanza - Stanza di gioco.
 * @param {number} valoreTarget - Valore numerico della carta da preparare in cima al sabot.
 * @returns {boolean} True se è stata trovata e preparata una carta uguale nel sabot.
 */
function preparaProssimaCartaPerValore(stanza, valoreTarget) {
    if (stanza.deck.length === 0) {
        stanza.deck = nuovoMazzo(NUMERO_MAZZI);
        stanza.avvisoTavolo = `Sabot esaurito: rimescolati ${NUMERO_MAZZI} nuovi mazzi (${TOTALE_CARTE_SABOT} carte).`;
    }

    const indiceMatch = stanza.deck.findIndex((carta) => carta.value === valoreTarget);
    if (indiceMatch === -1) return false;

    const [cartaMatch] = stanza.deck.splice(indiceMatch, 1);
    stanza.deck.push(cartaMatch);
    return true;
}

/**
 * Gestisce l'evento `giocatore:split`: divide una mano da 2 carte dello stesso valore in due mani:
 * - la mano attiva entra subito in gioco e pesca automaticamente la sua 2ª carta;
 * - la seconda mano resta con 1 sola carta finché la mano precedente non termina,
 *   poi pescherà la sua 2ª carta automaticamente al proprio turno.
 * Supporta re-split illimitato ("finchè giri doppia splitti").
 * Le mani risultanti hanno `daSplit = true`, quindi un eventuale 21 non vale come Blackjack naturale.
 *
 * @param {string} socketId - Identificativo del socket richiedente.
 */
function gestisciSplit(socketId) {
    const contesto = ottieniTurnoValido(socketId);
    if (!contesto) return;

    const { stanza, giocatore, mano } = contesto;
    if (!puoFareSplit(mano.carte)) return;

    const [primaCarta, secondaCarta] = mano.carte;

    // Mano corrente: parte dalla sola prima carta e riceve subito in automatico la 2ª carta
    mano.carte = [primaCarta];
    mano.punteggio = calcolaPunteggio(mano.carte);
    mano.stato = STATO_GIOCO.IN_CORSO;
    mano.raddoppiata = false;
    mano.daSplit = true;

    // Seconda mano derivata dallo Split: resta con 1 sola carta finché non arriva il suo turno
    const secondaMano = creaManoVuota(STATO_GIOCO.IN_CORSO);
    secondaMano.carte = [secondaCarta];
    secondaMano.punteggio = calcolaPunteggio(secondaMano.carte);
    secondaMano.daSplit = true;

    giocatore.mani.splice(giocatore.indiceManoAttiva + 1, 0, secondaMano);

    // La mano attiva riceve subito in automatico la sua 2ª carta; se si chiude subito (21/sballo),
    // avanza a cascata senza restituire un turno cliccabile (punto 1)
    assicuraSecondaCartaMano(stanza, mano);
    if (mano.stato !== STATO_GIOCO.IN_CORSO) {
        avanzaManoOTurno(stanza);
    }
    if (stanza.faseTavolo === FASE_TAVOLO.IN_GIOCO) {
        avviaTimerTurno(stanza);
    }
    inviaStatoTavolo(stanza);
}

/**
 * Gestisce l'evento `giocatore:testPescaDoppia`:
 * - se la mano attiva ha 1 carta, pesca subito una seconda carta dello stesso valore;
 * - se la mano attiva è in gioco con 2+ carte, prepara in cima al sabot una carta dello stesso
 *   valore della prima carta così che la prossima pesca automatica (es. dopo Split) formi una coppia.
 * Disabilitato quando ENABLE_TEST_EVENTS non è "true" (punto 2).
 *
 * @param {string} socketId - Identificativo del socket richiedente.
 */
function gestisciTestPescaDoppia(socketId) {
    if (!TEST_EVENTS_ABILITATI) return;
    const contesto = ottieniTurnoValido(socketId);
    if (!contesto) return;

    const { stanza, mano } = contesto;
    if (mano.carte.length === 0) return;

    const valoreTarget = mano.carte[0].value;
    if (mano.carte.length === 1) {
        mano.carte.push(estraiCartaPerValore(stanza, valoreTarget));
        mano.punteggio = calcolaPunteggio(mano.carte);
        if (mano.punteggio > 21) {
            mano.stato = STATO_GIOCO.PLAYER_SBALLATO;
        } else if (mano.punteggio === 21) {
            mano.stato = STATO_GIOCO.STAI;
        }
        stanza.avvisoTavolo = `Modalità Test Doppia: forzata una seconda carta di valore ${valoreTarget}.`;
        if (mano.stato !== STATO_GIOCO.IN_CORSO) avanzaManoOTurno(stanza);
    } else if (preparaProssimaCartaPerValore(stanza, valoreTarget)) {
        stanza.avvisoTavolo = `Modalità Test Doppia: prossima carta preparata con valore ${valoreTarget}.`;
    }

    inviaStatoTavolo(stanza);
}

// 7. GESTIONE DEI CANALI DI COMUNICAZIONE SOCKET.IO
io.on("connection", (socket) => {
    console.log("Un giocatore si è connesso:", socket.id);
    aggiungiGiocatore(socket);

    // Il giocatore sceglie/aggiorna il proprio nickname
    socket.on("giocatore:impostaNome", (nome) => {
        gestisciImpostaNome(socket.id, nome);
    });

    // Richiesta di avvio di una nuova mano nella stanza del giocatore
    socket.on("partita:inizia", () => {
        const stanzaId = socketAStanza.get(socket.id);
        const stanza = stanzaId ? stanze.get(stanzaId) : null;
        if (!stanza) return;

        console.log(`Richiesta nuova mano da ${socket.id} in ${stanza.id}`);
        avviaMano(stanza);
    });

    // Il giocatore di turno chiede una carta aggiuntiva per la mano attiva
    socket.on("giocatore:chiama", () => {
        gestisciChiamaCarta(socket.id);
    });

    // Il giocatore di turno si ferma sulla mano attiva
    socket.on("giocatore:sta", () => {
        gestisciStai(socket.id);
    });

    // Il giocatore di turno raddoppia sulla mano attiva (1 sola carta aggiuntiva)
    socket.on("giocatore:raddoppia", () => {
        gestisciRaddoppia(socket.id);
    });

    // Il giocatore di turno divide la mano attiva in due mani (re-split illimitato)
    socket.on("giocatore:split", () => {
        gestisciSplit(socket.id);
    });

    // Eventi test/cheat registrati solo con ENABLE_TEST_EVENTS=true (punto 2)
    if (TEST_EVENTS_ABILITATI) {
        socket.on("partita:testDoppia", () => {
            const stanzaId = socketAStanza.get(socket.id);
            const stanza = stanzaId ? stanze.get(stanzaId) : null;
            if (!stanza) return;

            console.log(`Richiesta mano Test Doppia da ${socket.id} in ${stanza.id}`);
            avviaManoTestDoppia(stanza, socket.id);
        });

        // Durante il test su mano splittata da 1 carta, forza una seconda carta dello stesso valore
        socket.on("giocatore:testPescaDoppia", () => {
            gestisciTestPescaDoppia(socket.id);
        });
    }

    // Pulizia alla chiusura della pagina o caduta della connessione
    socket.on("disconnect", () => {
        console.log("Giocatore disconnesso:", socket.id);
        rimuoviGiocatore(socket.id);
    });
});

// 8. AVVIO IN ASCOLTO SULLA PORTA (raggiungibile dalla LAN tramite il proxy Vite su /socket.io)
httpServer.listen(port, () => {
    const indirizzo = httpServer.address();
    const portaEffettiva = typeof indirizzo === "object" && indirizzo ? indirizzo.port : port;
    console.log(`Server in ascolto su http://localhost:${portaEffettiva}`);
});
