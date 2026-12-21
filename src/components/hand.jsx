/**
 * Renderizza graficamente le carte di una mano sul tavolo da gioco.
 * Se `nascondiPrimaCarta` è attivo, la prima carta viene mostrata coperta.
 *
 * @param {Array<{card: string, value: number}>} mano - Elenco delle carte da visualizzare.
 * @param {boolean} nascondiPrimaCarta - Indica se coprire la prima carta (carta segreta del banco).
 * @returns {JSX.Element[]} Elementi JSX corrispondenti alle carte della mano.
 */
export default function VisualizzaMano(mano, nascondiPrimaCarta) {
    return mano.map((carta, index) => {
        if (nascondiPrimaCarta === true && index === 0) {
            return (
                <div key="dealer-covered" className="playing-card card-covered">
                    <span className="card-back-icon">🂠</span>
                </div>
            );
        } else {
            const isRed = carta.card.includes("♥") || carta.card.includes("♦");
            return (
                <div key={`${carta.card}-${index}`} className={`playing-card ${isRed ? "card-red" : "card-black"}`}>
                    <span className="card-text">{carta.card}</span>
                </div>
            );
        }
    });
}
