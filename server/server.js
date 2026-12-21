// 1. IMPORT DELLE DIPENDENZE
import express from "express";          // Framework web minimale per Node.js
import { Server } from "socket.io";     // Gestore dei canali WebSocket bidirezionali
import cors from "cors";                // Permette a domini/porte diverse di comunicare (React -> Node)
import { createServer } from "http";    // Server HTTP nativo di Node (necessario a Socket.io)
import calcolaPunteggio from "../src/utility/calcolaPunteggio.js";
import nuovoMazzo from "../src/utility/nuovoMazzo.js";
import { STATO_GIOCO, FASE_TAVOLO } from "../src/utility/statiGioco.js";

// 2. CONFIGURAZIONE DELL'APPLICAZIONE E COSTANTI DI GIOCO
const app = express();
const port = 3001;
const MAX_GIOCATORI = 4;                         // Ogni 4 giocatori viene creata automaticamente una nuova stanza
const NUMERO_MAZZI = 6;                          // Numero di mazzi nel sabot condiviso
const TOTALE_CARTE_SABOT = NUMERO_MAZZI * 52;    // 312 carte totali per sabot

// MEMORIA DELLE STANZE IN CORSO:
// stanze: associa stanzaId (es. "stanza-1") allo stato condiviso del tavolo
// socketAStanza: associa ogni socket.id al relativo stanzaId per accesso rapido
const stanze = new Map();
const socketAStanza = new Map();

// Abilita CORS per le normali richieste HTTP di Express
app.use(cors());

// Creiamo il server HTTP incapsulando Express
const httpServer = createServer(app);

// Creiamo l'istanza di Socket.io agganciandola al server HTTP.
// Con `origin: true` accettiamo le connessioni locali provenienti sia da localhost sia dalla LAN.
const io = new Server(httpServer, {
    cors: {
        origin: true,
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
        avvisoTavolo: null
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

// 4. FUNZIONI HELPER ANTI-CHEAT E TRASMISSIONE DATI (PRINCIPIO DRY)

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

    // Filtro carte banco: durante la mano nascondiamo la prima carta con '🂠', a fine mano le mostriamo tutte
    let carteBancoVisibili = [];
    if (stanza.dealerHand.length > 0) {
        carteBancoVisibili = nascondiCartaBanco
            ? [{ card: "🂠", value: 0 }, stanza.dealerHand[1]]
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
    const giocatoriVisibili = stanza.giocatori.map((giocatore) => ({
        id: giocatore.id,
        posto: giocatore.posto,
        nome: giocatore.nome,
        playerHand: giocatore.playerHand,
        punteggio: calcolaPunteggio(giocatore.playerHand),
        stato: giocatore.stato
    }));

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
        avvisoTavolo: stanza.avvisoTavolo
    };
}

/**
 * Trasmette lo stato aggiornato e filtrato del tavolo a tutti i client connessi nella stanza.
 *
 * @param {object} stanza - Stanza destinataria dell'aggiornamento.
 */
function inviaStatoTavolo(stanza) {
    io.to(stanza.id).emit("tavolo:aggiornato", costruisciStatoTavolo(stanza));
}

// 5. MACCHINA DEI TURNI E LOGICA DI PARTITA

/**
 * Cerca l'indice del prossimo giocatore ancora attivo (`IN_CORSO`) a partire da un indice dato.
 *
 * @param {object} stanza - Stanza in gioco.
 * @param {number} indicePartenza - Indice iniziale da cui avviare la ricerca.
 * @returns {number} Indice del prossimo giocatore attivo, oppure -1 se tutti hanno terminato.
 */
function trovaProssimoGiocatoreAttivo(stanza, indicePartenza) {
    for (let i = indicePartenza; i < stanza.giocatori.length; i++) {
        if (stanza.giocatori[i].stato === STATO_GIOCO.IN_CORSO) {
            return i;
        }
    }
    return -1;
}

/**
 * Esegue il turno del banco al termine delle giocate di tutti i giocatori e assegna
 * il verdetto individuale a ciascuna postazione rimasta in gara (`STAI`).
 *
 * @param {object} stanza - Stanza di cui concludere la mano.
 */
function eseguiTurnoBanco(stanza) {
    stanza.faseTavolo = FASE_TAVOLO.TURNO_BANCO;
    stanza.indiceTurno = -1;

    // Il banco pesca fino ad almeno 17 solo se almeno un giocatore si è fermato con "Stai"
    const esistonoGiocatoriInGara = stanza.giocatori.some(
        (giocatore) => giocatore.stato === STATO_GIOCO.STAI
    );

    let punteggioDealer = calcolaPunteggio(stanza.dealerHand);
    if (esistonoGiocatoriInGara) {
        while (punteggioDealer < 17) {
            stanza.dealerHand.push(pescaCarta(stanza));
            punteggioDealer = calcolaPunteggio(stanza.dealerHand);
        }
    }

    // Calcolo del verdetto individuale per ogni sedia che attende il confronto col banco
    for (const giocatore of stanza.giocatori) {
        if (giocatore.stato !== STATO_GIOCO.STAI) {
            continue;
        }

        const punteggioGiocatore = calcolaPunteggio(giocatore.playerHand);
        if (punteggioDealer > 21) {
            giocatore.stato = STATO_GIOCO.DEALER_SBALLATO;
        } else if (punteggioDealer > punteggioGiocatore) {
            giocatore.stato = STATO_GIOCO.SCONFITTA;
        } else if (punteggioDealer < punteggioGiocatore) {
            giocatore.stato = STATO_GIOCO.VITTORIA;
        } else {
            giocatore.stato = STATO_GIOCO.PAREGGIO;
        }
    }

    stanza.faseTavolo = FASE_TAVOLO.FINE_MANO;
}

/**
 * Avanza il turno al giocatore successivo ancora in stato `IN_CORSO`.
 * Se non ci sono altri giocatori attivi, passa automaticamente la parola al banco.
 *
 * @param {object} stanza - Stanza in gioco.
 */
function avanzaTurno(stanza) {
    const prossimoIndice = trovaProssimoGiocatoreAttivo(stanza, stanza.indiceTurno + 1);
    if (prossimoIndice !== -1) {
        stanza.indiceTurno = prossimoIndice;
    } else {
        eseguiTurnoBanco(stanza);
    }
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
    stanza.avvisoTavolo = null;
    stanza.dealerHand = [];
    for (const giocatore of stanza.giocatori) {
        giocatore.playerHand = [];
        giocatore.punteggio = 0;
        giocatore.stato = STATO_GIOCO.IN_CORSO;
    }

    // Distribuzione iniziale in due giri (stile casinò reale)
    for (let giro = 0; giro < 2; giro++) {
        for (const giocatore of stanza.giocatori) {
            giocatore.playerHand.push(pescaCarta(stanza));
        }
        stanza.dealerHand.push(pescaCarta(stanza));
    }

    const punteggioDealer = calcolaPunteggio(stanza.dealerHand);

    // Controllo del Blackjack Naturale all'avvio
    if (punteggioDealer === 21) {
        for (const giocatore of stanza.giocatori) {
            const punteggioGiocatore = calcolaPunteggio(giocatore.playerHand);
            giocatore.punteggio = punteggioGiocatore;
            giocatore.stato =
                punteggioGiocatore === 21 ? STATO_GIOCO.PAREGGIO : STATO_GIOCO.SCONFITTA;
        }
        stanza.indiceTurno = -1;
        stanza.faseTavolo = FASE_TAVOLO.FINE_MANO;
        inviaStatoTavolo(stanza);
        return;
    }

    for (const giocatore of stanza.giocatori) {
        const punteggioGiocatore = calcolaPunteggio(giocatore.playerHand);
        giocatore.punteggio = punteggioGiocatore;
        if (punteggioGiocatore === 21) {
            giocatore.stato = STATO_GIOCO.BLACKJACK;
        }
    }

    // Assegnazione del primo turno al primo giocatore che non ha già fatto Blackjack
    const primoIndiceAttivo = trovaProssimoGiocatoreAttivo(stanza, 0);
    if (primoIndiceAttivo !== -1) {
        stanza.indiceTurno = primoIndiceAttivo;
        stanza.faseTavolo = FASE_TAVOLO.IN_GIOCO;
    } else {
        // Se tutti i giocatori hanno fatto Blackjack naturale, svela subito il banco e chiude la mano
        eseguiTurnoBanco(stanza);
    }

    inviaStatoTavolo(stanza);
}

// 6. GESTIONE CONNESSIONI, DISCONNESSIONI E AZIONI DEI GIOCATORI

/**
 * Inserisce un client appena connesso nella prima stanza disponibile (o ne crea una nuova
 * se tutte hanno già 4 giocatori) e notifica l'intero tavolo della stanza.
 *
 * @param {import("socket.io").Socket} socket - Connessione Socket.io del giocatore.
 */
function aggiungiGiocatore(socket) {
    const stanza = trovaOCreaStanzaDisponibile();
    const posto = assegnaPostoLibero(stanza);

    const nuovoGiocatore = {
        id: socket.id,
        posto,
        nome: `Giocatore ${posto}`,
        playerHand: [],
        punteggio: 0,
        stato: STATO_GIOCO.ATTESA_PROSSIMA_MANO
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
function rimuoviGiocatore(socketId) {
    const stanzaId = socketAStanza.get(socketId);
    if (!stanzaId) return;

    socketAStanza.delete(socketId);
    const stanza = stanze.get(stanzaId);
    if (!stanza) return;

    const indiceRimosso = stanza.giocatori.findIndex((giocatore) => giocatore.id === socketId);
    if (indiceRimosso === -1) return;

    stanza.giocatori.splice(indiceRimosso, 1);
    console.log(`Giocatore ${socketId} uscito da ${stanza.id} (${stanza.giocatori.length}/${MAX_GIOCATORI})`);

    // Pulizia della memoria: eliminiamo la stanza se non ci sono più giocatori connessi
    if (stanza.giocatori.length === 0) {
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
            } else {
                eseguiTurnoBanco(stanza);
            }
        }
    }

    inviaStatoTavolo(stanza);
}

/**
 * Recupera la stanza e il giocatore solo se il socket ha effettivamente il permesso di giocare
 * in questo istante (fase `IN_GIOCO`, turno corrispondente e stato `IN_CORSO`).
 *
 * @param {string} socketId - Identificativo del socket che ha inviato l'azione.
 * @returns {{stanza: object, giocatore: object} | null} Coppia stanza/giocatore se autorizzato, altrimenti null.
 */
function ottieniTurnoValido(socketId) {
    const stanzaId = socketAStanza.get(socketId);
    if (!stanzaId) return null;

    const stanza = stanze.get(stanzaId);
    if (!stanza || stanza.faseTavolo !== FASE_TAVOLO.IN_GIOCO) return null;

    const giocatoreAttivo = stanza.giocatori[stanza.indiceTurno];
    if (!giocatoreAttivo || giocatoreAttivo.id !== socketId) return null;
    if (giocatoreAttivo.stato !== STATO_GIOCO.IN_CORSO) return null;

    return { stanza, giocatore: giocatoreAttivo };
}

/**
 * Gestisce l'evento `giocatore:chiama`: estrae una carta dal sabot condiviso per il giocatore di turno.
 * Se il punteggio supera 21, marca il giocatore come sballato e passa automaticamente il turno.
 *
 * @param {string} socketId - Identificativo del socket richiedente.
 */
function gestisciChiamaCarta(socketId) {
    const contesto = ottieniTurnoValido(socketId);
    if (!contesto) return;

    const { stanza, giocatore } = contesto;
    giocatore.playerHand.push(pescaCarta(stanza));
    giocatore.punteggio = calcolaPunteggio(giocatore.playerHand);

    if (giocatore.punteggio > 21) {
        giocatore.stato = STATO_GIOCO.PLAYER_SBALLATO;
        avanzaTurno(stanza);
    }

    inviaStatoTavolo(stanza);
}

/**
 * Gestisce l'evento `giocatore:sta`: chiude il turno del giocatore attivo lasciandolo in attesa
 * del confronto finale con il banco e passa la parola al giocatore successivo.
 *
 * @param {string} socketId - Identificativo del socket richiedente.
 */
function gestisciStai(socketId) {
    const contesto = ottieniTurnoValido(socketId);
    if (!contesto) return;

    const { stanza, giocatore } = contesto;
    giocatore.stato = STATO_GIOCO.STAI;
    avanzaTurno(stanza);

    inviaStatoTavolo(stanza);
}

// 7. GESTIONE DEI CANALI DI COMUNICAZIONE SOCKET.IO
io.on("connection", (socket) => {
    console.log("Un giocatore si è connesso:", socket.id);
    aggiungiGiocatore(socket);

    // Richiesta di avvio di una nuova mano nella stanza del giocatore
    socket.on("partita:inizia", () => {
        const stanzaId = socketAStanza.get(socket.id);
        const stanza = stanzaId ? stanze.get(stanzaId) : null;
        if (!stanza) return;

        console.log(`Richiesta nuova mano da ${socket.id} in ${stanza.id}`);
        avviaMano(stanza);
    });

    // Il giocatore di turno chiede una carta aggiuntiva
    socket.on("giocatore:chiama", () => {
        gestisciChiamaCarta(socket.id);
    });

    // Il giocatore di turno si ferma e passa la mano
    socket.on("giocatore:sta", () => {
        gestisciStai(socket.id);
    });

    // Pulizia alla chiusura della pagina o caduta della connessione
    socket.on("disconnect", () => {
        console.log("Giocatore disconnesso:", socket.id);
        rimuoviGiocatore(socket.id);
    });
});

// 8. AVVIO IN ASCOLTO SULLA PORTA (raggiungibile dalla LAN tramite il proxy Vite su /socket.io)
httpServer.listen(port, () => {
    console.log(`Server in ascolto su http://localhost:${port}`);
});
