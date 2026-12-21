import { io } from 'socket.io-client'; // 1. IMPORT DEL CLIENT SOCKET.IO E DELLE DIPENDENZE REACT
import { useState, useEffect } from 'react';
import { STATO_GIOCO, FASE_TAVOLO, messaggiEsito, etichetteStato } from './utility/statiGioco';
import VisualizzaMano from './components/hand';
import './App.css';

// 2. INIZIALIZZAZIONE DELLA CONNESSIONE WEBSOCKET
// IMPORTANTE: Dichiariamo il socket FUORI dal componente App().
// In questo modo la connessione viene creata una sola volta al caricamento del file,
// evitando che React apra una nuova connessione a ogni singolo re-render dell'interfaccia.
// Usiamo la stessa origine del browser (senza "localhost:3001" cablato): in locale Vite inoltra
// automaticamente `/socket.io` (HTTP e WebSocket) al server Node sulla porta 3001, così funziona
// anche da smartphone/altri PC collegati alla stessa rete Wi-Fi tramite l'IP del computer.
const socket = io();

/**
 * Componente principale dell'interfaccia Blackjack multiplayer.
 * Si sincronizza con la stanza assegnata dal server tramite Socket.io e mostra
 * il banco condiviso, tutte le postazioni collegate (fino a 4) e i comandi del turno attivo.
 *
 * @returns {JSX.Element} Interfaccia completa del tavolo da gioco.
 */
function App() {
  // STATI LOCALI DELL'INTERFACCIA (Ricevuti dal Server)
  const [connesso, setConnesso] = useState(socket.connected);
  const [mioId, setMioId] = useState(socket.id ?? "");
  const [numeroStanza, setNumeroStanza] = useState(null);
  const [maxGiocatori, setMaxGiocatori] = useState(4);
  const [giocatori, setGiocatori] = useState([]);
  const [dealerHand, setDealerHand] = useState([]);
  const [punteggioDealer, setPunteggioDealer] = useState(0);
  const [indiceTurno, setIndiceTurno] = useState(-1);
  const [faseTavolo, setFaseTavolo] = useState(FASE_TAVOLO.ATTESA_GIOCATORI);
  const [deckCount, setDeckCount] = useState(312);
  const [totaleCarteSabot, setTotaleCarteSabot] = useState(312);
  const [mazziInGioco, setMazziInGioco] = useState(6);
  const [avvisoTavolo, setAvvisoTavolo] = useState(null);

  useEffect(() => {
    /**
     * Aggiorna lo stato locale quando il client stabilisce la connessione al server.
     */
    function gestisciConnessione() {
      setConnesso(true);
      setMioId(socket.id ?? "");
    }

    /**
     * Aggiorna lo stato locale quando la connessione con il server viene interrotta.
     */
    function gestisciDisconnessione() {
      setConnesso(false);
    }

    /**
     * Riceve lo stato aggiornato e filtrato della stanza dal server e aggiorna la UI.
     *
     * @param {object} dati - Pacchetto dati inviato dall'evento `tavolo:aggiornato`.
     */
    function gestisciAggiornamentoTavolo(dati) {
      setNumeroStanza(dati.numeroStanza);
      setMaxGiocatori(dati.maxGiocatori);
      setGiocatori(dati.giocatori);
      setDealerHand(dati.carteBanco);
      setPunteggioDealer(dati.punteggioBanco);
      setIndiceTurno(dati.indiceTurno);
      setFaseTavolo(dati.faseTavolo);
      setDeckCount(dati.numeroCarteMazzo);
      setTotaleCarteSabot(dati.totaleCarteSabot);
      setMazziInGioco(dati.mazziInGioco);
      setAvvisoTavolo(dati.avvisoTavolo);
    }

    // 1. ASCOLTO (Setup): registrazione degli eventi Socket.io
    socket.on('connect', gestisciConnessione);
    socket.on('disconnect', gestisciDisconnessione);
    socket.on('tavolo:aggiornato', gestisciAggiornamentoTavolo);

    // 2. PULIZIA (Cleanup): rimuove gli ascoltatori quando il componente si smonta
    return () => {
      socket.off('connect', gestisciConnessione);
      socket.off('disconnect', gestisciDisconnessione);
      socket.off('tavolo:aggiornato', gestisciAggiornamentoTavolo);
    };
  }, []);

  /**
   * Invia al server la richiesta di pescare una carta durante il proprio turno.
   */
  function chiamaCarta() {
    socket.emit('giocatore:chiama');
  }

  /**
   * Invia al server la decisione di fermarsi ("Stai") e passare il turno.
   */
  function stay() {
    socket.emit('giocatore:sta');
  }

  /**
   * Invia al server la richiesta di distribuire una nuova mano per tutta la stanza.
   */
  function nuovaPartita() {
    socket.emit('partita:inizia');
  }

  /**
   * Restituisce il testo descrittivo dello stato o dell'esito da mostrare su una postazione.
   *
   * @param {object} giocatore - Dati della postazione giocatore.
   * @param {boolean} isTurnoAttivo - True se è attualmente il turno di questa postazione.
   * @returns {string} Etichetta testuale leggibile per lo stato del giocatore.
   */
  function ottieniTestoStato(giocatore, isTurnoAttivo) {
    if (isTurnoAttivo) {
      return giocatore.id === mioId ? "È il tuo turno!" : "Sta giocando...";
    }
    return messaggiEsito[giocatore.stato] ?? etichetteStato[giocatore.stato] ?? "";
  }

  // Calcolo dei permessi sui pulsanti in base al turno reale ricevuto dal server
  const giocatoreAttivo = faseTavolo === FASE_TAVOLO.IN_GIOCO ? giocatori[indiceTurno] : null;
  const isMioTurno =
    giocatoreAttivo?.id === mioId && giocatoreAttivo?.stato === STATO_GIOCO.IN_CORSO;
  const puoAvviareMano =
    connesso &&
    giocatori.length > 0 &&
    (faseTavolo === FASE_TAVOLO.ATTESA_GIOCATORI || faseTavolo === FASE_TAVOLO.FINE_MANO);
  const nascondiCartaBanco =
    faseTavolo === FASE_TAVOLO.IN_GIOCO || faseTavolo === FASE_TAVOLO.TURNO_BANCO;

  return (
    <div className="casino-app">
      <header className="casino-header">
        <h1>♠ Blackjack Royale ♥</h1>
        <div className="header-badges">
          <div className="deck-counter">
            Stanza:{' '}
            <span>{numeroStanza ? `#${numeroStanza} (${giocatori.length}/${maxGiocatori})` : "..."}</span>
          </div>
          <div className="deck-counter">
            Sabot ({mazziInGioco} mazzi):{' '}
            <span>
              {deckCount} / {totaleCarteSabot}
            </span>
          </div>
          <div className={`connection-badge ${connesso ? "online" : "offline"}`}>
            {connesso ? "Connesso" : "Disconnesso"}
          </div>
        </div>
      </header>

      <main className="blackjack-table">
        {/* Sezione Banco */}
        <section className="hand-area dealer-area">
          <div className="area-info">
            <h2>BANCO</h2>
            <div className="score-pill">
              Punteggio: <strong>{dealerHand.length > 0 ? punteggioDealer : "-"}</strong>
            </div>
          </div>
          <div className="cards-row">
            {dealerHand.length > 0 ? (
              VisualizzaMano(dealerHand, nascondiCartaBanco)
            ) : (
              <p className="table-hint">In attesa della distribuzione delle carte...</p>
            )}
          </div>
        </section>

        {/* Banner informativo di sistema (es. rimescolamento sabot o turno attivo) */}
        {avvisoTavolo && (
          <div className="outcome-banner system-notice">
            <p>{avvisoTavolo}</p>
          </div>
        )}

        {faseTavolo === FASE_TAVOLO.IN_GIOCO && giocatoreAttivo && (
          <div className="turn-banner">
            {giocatoreAttivo.id === mioId
              ? "Tocca a te! Scegli se chiamare carta o stare."
              : `Turno di ${giocatoreAttivo.nome}`}
          </div>
        )}

        {faseTavolo === FASE_TAVOLO.ATTESA_GIOCATORI && (
          <div className="outcome-banner waiting-banner">
            <h2>
              Tavolo pronto ({giocatori.length}/{maxGiocatori} giocatori) — Premi &quot;Distribuisci
              Carte&quot; per iniziare
            </h2>
          </div>
        )}

        {/* Sezione Multi-Postazione Giocatori */}
        <section className="players-grid" aria-label="Postazioni giocatori">
          {giocatori.map((giocatore, index) => {
            const isMioPosto = giocatore.id === mioId;
            const isTurnoAttivo =
              faseTavolo === FASE_TAVOLO.IN_GIOCO && indiceTurno === index;
            const testoStato = ottieniTestoStato(giocatore, isTurnoAttivo);
            const classiPostazione = [
              "player-seat",
              isMioPosto ? "mio-posto" : "",
              isTurnoAttivo ? "postazione-attiva" : ""
            ]
              .filter(Boolean)
              .join(" ");

            return (
              <article key={giocatore.id} className={classiPostazione}>
                <div className="seat-header">
                  <h2>
                    {giocatore.nome} {isMioPosto && <span className="you-badge">TU</span>}
                  </h2>
                  <div className="score-pill">
                    Punteggio: <strong>{giocatore.playerHand.length > 0 ? giocatore.punteggio : "-"}</strong>
                  </div>
                </div>

                <div className="cards-row">
                  {giocatore.playerHand.length > 0 ? (
                    VisualizzaMano(giocatore.playerHand, false)
                  ) : (
                    <span className="seat-empty-cards">Nessuna carta</span>
                  )}
                </div>

                {testoStato && (
                  <div className={`seat-status status-${giocatore.stato.toLowerCase()}`}>
                    {testoStato}
                  </div>
                )}
              </article>
            );
          })}
        </section>

        {/* Pulsantiera di Gioco */}
        <footer className="table-controls">
          <button
            className="action-btn hit-btn"
            onClick={chiamaCarta}
            disabled={!isMioTurno}
          >
            Chiama Carta
          </button>

          <button
            className="action-btn stand-btn"
            onClick={stay}
            disabled={!isMioTurno}
          >
            Stai
          </button>

          {puoAvviareMano && (
            <button className="action-btn replay-btn" onClick={nuovaPartita}>
              {faseTavolo === FASE_TAVOLO.ATTESA_GIOCATORI ? "Distribuisci Carte" : "Nuova Mano"}
            </button>
          )}
        </footer>
      </main>
    </div>
  );
}

export default App;
