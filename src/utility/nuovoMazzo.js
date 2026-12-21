const seeds = ["♠", "♥", "♦", "♣"];
const numbers = ["A", "2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K"];

/**
 * Crea e mescola un sabot di carte da Blackjack composto da uno o più mazzi standard da 52 carte.
 * Utilizza l'algoritmo di Fisher-Yates per garantire una distribuzione casuale uniforme.
 *
 * @param {number} [numeroMazzi=6] - Numero di mazzi da inserire nel sabot (predefinito: 6 mazzi = 312 carte).
 * @returns {Array<{card: string, value: number}>} Array di carte mescolate pronte per essere pescate.
 */
export default function nuovoMazzo(numeroMazzi = 6) {
    const mazzo = [];

    // Ripete la generazione del mazzo standard per il numero di mazzi richiesto
    for (let m = 0; m < numeroMazzi; m++) {
        for (let i = 0; i < seeds.length; i++) {
            for (let j = 0; j < numbers.length; j++) {
                let score = 0;
                if (numbers[j] === "A") {
                    score = 11;
                } else if (numbers[j] === "J" || numbers[j] === "Q" || numbers[j] === "K") {
                    score = 10;
                } else {
                    score = Number(numbers[j]);
                }
                mazzo.push({ card: `${numbers[j]}${seeds[i]}`, value: score });
            }
        }
    }

    // --- ALGORITMO DI FISHER-YATES PER MESCOLARE ---
    for (let i = mazzo.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        // Scambia l'elemento i-esimo con un elemento casuale j-esimo
        [mazzo[i], mazzo[j]] = [mazzo[j], mazzo[i]];
    }

    return mazzo;
}