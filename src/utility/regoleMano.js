import { STATO_GIOCO } from "./statiGioco.js";
import calcolaPunteggio from "./calcolaPunteggio.js";

/**
 * Crea la struttura iniziale di una singola mano appartenente a un giocatore.
 *
 * @param {string} [statoIniziale=STATO_GIOCO.IN_CORSO] - Stato iniziale assegnato alla mano.
 * @returns {{carte: Array<{card: string, value: number}>, punteggio: number, stato: string, raddoppiata: boolean, daSplit: boolean}} Nuovo oggetto mano.
 */
export function creaManoVuota(statoIniziale = STATO_GIOCO.IN_CORSO) {
    return {
        carte: [],
        punteggio: 0,
        stato: statoIniziale,
        raddoppiata: false,
        daSplit: false
    };
}

/**
 * Estrae il rango di una carta dal suo identificativo testuale (es. "10♠" -> "10", "J♥" -> "J").
 *
 * @param {{card?: string}} carta - Oggetto carta da cui leggere il rango.
 * @returns {string} Rango della carta, oppure stringa vuota se non disponibile.
 */
function estraiRango(carta) {
    if (!carta || typeof carta.card !== "string" || carta.card.length === 0) {
        return "";
    }
    // Il seme è l'ultimo carattere Unicode; il rango è tutto ciò che lo precede
    return carta.card.slice(0, -1);
}

/**
 * Verifica se una mano può essere divisa (Split): consentito solo con 2 carte dello stesso rango
 * (10/10, J/J, Q/Q, K/K, A/A, ecc.). Non è consentito lo split tra carte diverse con stesso valore (es. K/Q).
 * Supporta il re-split illimitato sulle nuove mani da 2 carte.
 *
 * @param {Array<{card: string, value: number}>} carte - Elenco delle carte della mano.
 * @returns {boolean} True se è consentito effettuare Split, altrimenti false.
 */
export function puoFareSplit(carte) {
    if (!Array.isArray(carte) || carte.length !== 2) {
        return false;
    }
    const [primaCarta, secondaCarta] = carte;
    if (!primaCarta || !secondaCarta) {
        return false;
    }
    const rangoA = estraiRango(primaCarta);
    const rangoB = estraiRango(secondaCarta);
    return rangoA !== "" && rangoA === rangoB;
}

/**
 * Verifica se una mano può chiudere il turno con "Stai":
 * richiede almeno 2 carte (es. dopo uno Split, ogni mano da 1 carta deve prima pescare la seconda).
 *
 * @param {{carte: Array<{card: string, value: number}>}} mano - Oggetto mano da valutare.
 * @returns {boolean} True se è consentito fermarsi con "Stai", altrimenti false.
 */
export function puoFareStai(mano) {
    if (!mano || !Array.isArray(mano.carte)) {
        return false;
    }
    return mano.carte.length >= 2;
}

/**
 * Verifica se una mano può essere raddoppiata (Double):
 * consentito solo sulle prime 2 carte della mano e se non è già stata raddoppiata.
 * È consentito anche dopo uno Split (regola DAS - Double After Split).
 *
 * @param {{carte: Array<{card: string, value: number}>, raddoppiata?: boolean}} mano - Oggetto mano da valutare.
 * @returns {boolean} True se è consentito effettuare Double, altrimenti false.
 */
export function puoFareDouble(mano) {
    if (!mano || !Array.isArray(mano.carte)) {
        return false;
    }
    return mano.carte.length === 2 && !mano.raddoppiata;
}

/**
 * Verifica se una mano può ancora ricevere una carta con "Chiama Carta".
 * A 21 la mano viene chiusa automaticamente (auto-stand), quindi non si può più pescare;
 * il controllo usa il punteggio calcolato per gestire correttamente gli assi soft/hard.
 *
 * @param {{carte: Array<{card: string, value: number}>}} mano - Oggetto mano da valutare.
 * @returns {boolean} True se è lecito chiamare un'altra carta, altrimenti false.
 */
export function puoFareChiama(mano) {
    if (!mano || !Array.isArray(mano.carte) || mano.carte.length === 0) {
        return false;
    }
    return calcolaPunteggio(mano.carte) < 21;
}
