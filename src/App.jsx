import { io } from 'socket.io-client'; // 1. IMPORT DEL CLIENT SOCKET.IO E DELLE DIPENDENZE REACT
import { useState, useEffect } from 'react';
import { STATO_GIOCO, FASE_TAVOLO, messaggiEsito, etichetteStato } from './utility/statiGioco';
import VisualizzaMano from './components/hand';
import CircularTimer from './components/CircularTimer';
import './App.css';

/**
 * Restituisce un identificativo di sessione persistente per il browser corrente,
 * così un refresh della pagina entro 30 secondi permette di rientrare nella stessa mano.
 *
 * @returns {string} Token di sessione stabile.
 */
function ottieniSessionId() {
  const chiave = 'blackjack:sessionId';
  try {
    let id = localStorage.getItem(chiave);
    if (!id) {
      id =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID()
          : `sess-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
      localStorage.setItem(chiave, id);
    }
    return id;
  } catch {
    return `sess-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  }
}

// 2. INIZIALIZZAZIONE DELLA CONNESSIONE WEBSOCKET
// IMPORTANTE: Dichiariamo il socket FUORI dal componente App().
// In questo modo la connessione viene creata una sola volta al caricamento del file,
// evitando che React apra una nuova connessione a ogni singolo re-render dell'interfaccia.
// Usiamo la stessa origine del browser (senza "localhost:3001" cablato): in locale Vite inoltra
// automaticamente `/socket.io` (HTTP e WebSocket) al server Node sulla porta 3001, così funziona
// anche da smartphone/altri PC collegati alla stessa rete Wi-Fi tramite l'IP del computer.
const socket = io({
  auth: (cb) => cb({ sessionId: ottieniSessionId() })
});

/**
 * Componente principale dell'interfaccia Blackjack multiplayer.
 * Si sincronizza con la stanza assegnata dal server tramite Socket.io e mostra
 * il banco condiviso, tutte le postazioni collegate (fino a 4), eventuali mani divise (Split)
 * e i comandi disponibili sul turno attivo (Chiama, Stai, Double, Split).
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
  const [prossimaManoAlle, setProssimaManoAlle] = useState(null);
  const [prossimaManoDurataMs, setProssimaManoDurataMs] = useState(60000);
  const [turnoScadeAlle, setTurnoScadeAlle] = useState(null);
  const [turnoDurataMs, setTurnoDurataMs] = useState(10000);
  // Flag di abilitazione degli eventi test dal server: default false (fail-closed)
  const [testEventsAbilitati, setTestEventsAbilitati] = useState(false);
  const [nickname, setNickname] = useState(() => {
    try {
      return localStorage.getItem('blackjack:nickname') ?? '';
    } catch {
      return '';
    }
  });

  useEffect(() => {
    /**
     * Aggiorna lo stato locale quando il client stabilisce la connessione al server.
     */
    function gestisciConnessione() {
      setConnesso(true);
      setMioId(socket.id ?? "");
      // Riapplica il nickname salvato a ogni (ri)connessione, così il server lo conosce subito
      try {
        const nomeSalvato = localStorage.getItem('blackjack:nickname');
        if (nomeSalvato && nomeSalvato.trim()) {
          socket.emit('giocatore:impostaNome', nomeSalvato);
        }
      } catch {
        // Se localStorage non è disponibile si prosegue con il nome assegnato dal server
      }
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
      setProssimaManoAlle(dati.prossimaManoAlle ?? null);
      setProssimaManoDurataMs(dati.prossimaManoDurataMs ?? 60000);
      setTurnoScadeAlle(dati.turnoScadeAlle ?? null);
      setTurnoDurataMs(dati.turnoDurataMs ?? 10000);
      setTestEventsAbilitati(Boolean(dati.testEventsAbilitati));
    }

    // 1. ASCOLTO (Setup): registrazione degli eventi Socket.io
    socket.on('connect', gestisciConnessione);
    socket.on('disconnect', gestisciDisconnessione);
    socket.on('tavolo:aggiornato', gestisciAggiornamentoTavolo);

    // Se il socket era già connesso prima della registrazione dei listener, applichiamo subito
    // lo stato di connessione e il nickname salvato (evita la race su connessioni molto rapide).
    if (socket.connected) {
      gestisciConnessione();
    }

    // 2. PULIZIA (Cleanup): rimuove gli ascoltatori quando il componente si smonta
    return () => {
      socket.off('connect', gestisciConnessione);
      socket.off('disconnect', gestisciDisconnessione);
      socket.off('tavolo:aggiornato', gestisciAggiornamentoTavolo);
    };
  }, []);

  /**
   * Invia al server la richiesta di pescare una carta per la mano attiva.
   */
  function chiamaCarta() {
    socket.emit('giocatore:chiama');
  }

  /**
   * Invia al server la decisione di fermarsi ("Stai") sulla mano attiva.
   */
  function stay() {
    socket.emit('giocatore:sta');
  }

  /**
   * Invia al server la richiesta di raddoppiare (Double) la mano attiva pescando una sola carta.
   */
  function raddoppia() {
    socket.emit('giocatore:raddoppia');
  }

  /**
   * Invia al server la richiesta di dividere (Split) la mano attiva in due mani separate.
   */
  function dividi() {
    socket.emit('giocatore:split');
  }

  /**
   * Salva il nickname scelto dal giocatore e lo comunica al server per aggiornare la postazione.
   *
   * @param {import('react').ChangeEvent<HTMLInputElement>} evento - Evento di modifica dell'input.
   */
  function cambiaNickname(evento) {
    const valore = evento.target.value.slice(0, 20);
    setNickname(valore);
    try {
      localStorage.setItem('blackjack:nickname', valore);
    } catch {
      // La persistenza è opzionale: il nome viene comunque inviato al server
    }
    socket.emit('giocatore:impostaNome', valore);
  }

  /**
   * Funzione di test per forzare una coppia di carte e incatenare più Split nella stessa giocata.
   * - Se la mano non è ancora iniziata (o è terminata), avvia una mano con coppia forzata dal sabot.
   * - Se è il proprio turno, prepara in cima al sabot una carta uguale (così la prossima pesca
   *   automatica dopo Split o su Chiama Carta forma una nuova coppia).
   */
  function forzaDoppiaTest() {
    if (puoAvviareMano) {
      socket.emit('partita:testDoppia');
    } else if (isMioTurno) {
      socket.emit('giocatore:testPescaDoppia');
    }
  }

  /**
   * Restituisce l'elenco normalizzato delle mani di un giocatore per la visualizzazione.
   *
   * @param {object} giocatore - Dati della postazione giocatore ricevuti dal server.
   * @returns {Array<object>} Elenco delle mani del giocatore.
   */
  function ottieniManiGiocatore(giocatore) {
    if (Array.isArray(giocatore.mani) && giocatore.mani.length > 0) {
      return giocatore.mani;
    }
    return [
      {
        carte: giocatore.playerHand ?? [],
        punteggio: giocatore.punteggio ?? 0,
        stato: giocatore.stato ?? STATO_GIOCO.ATTESA_PROSSIMA_MANO,
        raddoppiata: false,
        daSplit: false,
        puoChiama: false,
        puoStai: false,
        puoSplit: false,
        puoDouble: false,
        attendeCartaDopoSplit: false
      }
    ];
  }

  /**
   * Restituisce il testo descrittivo dello stato o dell'esito da mostrare su una singola mano.
   *
   * @param {object} mano - Dati della singola mano.
   * @param {boolean} isMioPosto - True se la postazione appartiene a questo browser.
   * @param {boolean} isManoAttiva - True se questa specifica mano ha attualmente il turno.
   * @returns {string} Etichetta testuale leggibile per lo stato della mano.
   */
  function ottieniTestoStatoMano(mano, isMioPosto, isManoAttiva) {
    if (isManoAttiva) {
      // Caso di sicurezza: una mano splittata non dovrebbe mai arrivare attiva con 1 sola carta
      if (mano.attendeCartaDopoSplit) {
        return isMioPosto ? "In attesa della 2ª carta..." : "Deve pescare la 2ª carta...";
      }
      return isMioPosto ? "È il tuo turno!" : "Sta giocando...";
    }
    if (mano.daSplit && mano.carte.length === 1 && mano.stato === STATO_GIOCO.IN_CORSO) {
      return "In attesa della 2ª carta";
    }
    return messaggiEsito[mano.stato] ?? etichetteStato[mano.stato] ?? "";
  }

  // Calcolo dei permessi sui pulsanti in base al turno reale e ai flag ricevuti dal server
  const giocatoreAttivo = faseTavolo === FASE_TAVOLO.IN_GIOCO ? giocatori[indiceTurno] : null;
  const maniGiocatoreAttivo = giocatoreAttivo ? ottieniManiGiocatore(giocatoreAttivo) : [];
  const indiceManoAttivaCorrente = giocatoreAttivo?.indiceManoAttiva ?? -1;
  const manoAttivaCorrente =
    indiceManoAttivaCorrente >= 0 ? maniGiocatoreAttivo[indiceManoAttivaCorrente] : null;
  const isMioTurno =
    giocatoreAttivo?.id === mioId && manoAttivaCorrente?.stato === STATO_GIOCO.IN_CORSO;
  const puoChiama = isMioTurno && Boolean(manoAttivaCorrente?.puoChiama ?? false);
  const puoStai = isMioTurno && Boolean(manoAttivaCorrente?.puoStai ?? manoAttivaCorrente?.carte.length >= 2);
  // Double consentito rigorosamente solo con esattamente 2 carte e mano non già raddoppiata
  const puoDouble =
    isMioTurno &&
    Boolean(manoAttivaCorrente?.puoDouble) &&
    manoAttivaCorrente?.carte.length === 2 &&
    !manoAttivaCorrente?.raddoppiata;
  const puoSplit = isMioTurno && Boolean(manoAttivaCorrente?.puoSplit);
  const puoAvviareMano =
    connesso &&
    giocatori.length > 0 &&
    (faseTavolo === FASE_TAVOLO.ATTESA_GIOCATORI || faseTavolo === FASE_TAVOLO.FINE_MANO);
  const puoTestDoppia = puoAvviareMano || isMioTurno;
  const nascondiCartaBanco =
    faseTavolo === FASE_TAVOLO.IN_GIOCO || faseTavolo === FASE_TAVOLO.TURNO_BANCO;

  return (
    <div className="casino-app">
      <header className="casino-header">
        <h1>♠ Blackjack Royale ♥</h1>
        <label className="nickname-field">
          Nickname:
          <input
            type="text"
            value={nickname}
            onChange={cambiaNickname}
            maxLength={20}
            placeholder="Il tuo nome"
            aria-label="Scegli il tuo nickname"
          />
        </label>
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
              <CircularTimer
                scadeAlle={prossimaManoAlle}
                durataMs={prossimaManoDurataMs}
                label="Prossima mano"
                size="md"
              />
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
          <div className="turn-banner turn-banner-with-timer">
            <CircularTimer
              scadeAlle={turnoScadeAlle}
              durataMs={turnoDurataMs}
              size="sm"
            />
            <span>
              {giocatoreAttivo.id === mioId
                ? maniGiocatoreAttivo.length > 1
                  ? `Tocca a te! (Mano ${indiceManoAttivaCorrente + 1}/${maniGiocatoreAttivo.length})`
                  : "Tocca a te! Scegli la tua mossa."
                : maniGiocatoreAttivo.length > 1
                  ? `Turno di ${giocatoreAttivo.nome} (Mano ${indiceManoAttivaCorrente + 1}/${maniGiocatoreAttivo.length})`
                  : `Turno di ${giocatoreAttivo.nome}`}
            </span>
          </div>
        )}

        {faseTavolo === FASE_TAVOLO.ATTESA_GIOCATORI && (
          <div className="outcome-banner waiting-banner">
            <h2>
              Tavolo pronto ({giocatori.length}/{maxGiocatori} giocatori) — La partita inizierà allo
              scadere del timer
            </h2>
          </div>
        )}

        {/* Sezione Multi-Postazione Giocatori */}
        <section className="players-grid" aria-label="Postazioni giocatori">
          {giocatori.map((giocatore, index) => {
            const isMioPosto = giocatore.id === mioId;
            const isTurnoAttivo =
              faseTavolo === FASE_TAVOLO.IN_GIOCO && indiceTurno === index;
            const mani = ottieniManiGiocatore(giocatore);
            const haPiuMani = mani.length > 1;
            const classiPostazione = [
              "player-seat",
              isMioPosto ? "mio-posto" : "",
              isTurnoAttivo ? "postazione-attiva" : "",
              haPiuMani ? "postazione-split" : ""
            ]
              .filter(Boolean)
              .join(" ");

            return (
              <article key={giocatore.id} className={classiPostazione}>
                <div className="seat-header">
                  <h2>
                    {giocatore.nome}{' '}
                    {isMioPosto && <span className="you-badge">TU</span>}
                    {giocatore.connesso === false && (
                      <span className="reconnecting-badge">Riconnessione…</span>
                    )}
                  </h2>
                </div>

                <div className={`seat-hands ${haPiuMani ? "multiple-hands" : ""}`}>
                  {mani.map((mano, indiceMano) => {
                    const isManoAttiva =
                      isTurnoAttivo &&
                      indiceMano === giocatore.indiceManoAttiva &&
                      mano.stato === STATO_GIOCO.IN_CORSO;
                    const testoStato = ottieniTestoStatoMano(mano, isMioPosto, isManoAttiva);
                    const classiMano = [
                      "player-hand-box",
                      isManoAttiva && haPiuMani ? "mano-attiva" : ""
                    ]
                      .filter(Boolean)
                      .join(" ");

                    return (
                      <div key={`${giocatore.id}-mano-${indiceMano}`} className={classiMano}>
                        <div className="hand-meta">
                          {haPiuMani && <span className="hand-label">Mano {indiceMano + 1}</span>}
                          <div className="score-pill">
                            Punteggio:{' '}
                            <strong>{mano.carte.length > 0 ? mano.punteggio : "-"}</strong>
                          </div>
                          {mano.daSplit && <span className="hand-flag split-flag">SPLIT</span>}
                          {mano.raddoppiata && <span className="hand-flag double-flag">2×</span>}
                        </div>

                        <div className="cards-row">
                          {mano.carte.length > 0 ? (
                            VisualizzaMano(mano.carte, false)
                          ) : (
                            <span className="seat-empty-cards">Nessuna carta</span>
                          )}
                        </div>

                        {testoStato && (
                          <div className={`seat-status status-${mano.stato.toLowerCase()}`}>
                            {testoStato}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </article>
            );
          })}
        </section>

        {/* Pulsantiera di Gioco */}
        <footer className="table-controls">
          <button
            className="action-btn hit-btn"
            onClick={chiamaCarta}
            disabled={!puoChiama}
          >
            Chiama Carta
          </button>

          <button
            className="action-btn stand-btn"
            onClick={stay}
            disabled={!puoStai}
          >
            Stai
          </button>

          <button
            className="action-btn double-btn"
            onClick={raddoppia}
            disabled={!puoDouble}
          >
            Double (2×)
          </button>

          <button
            className="action-btn split-btn"
            onClick={dividi}
            disabled={!puoSplit}
          >
            Split
          </button>

          {testEventsAbilitati && (
            <button
              className="action-btn test-btn"
              onClick={forzaDoppiaTest}
              disabled={!puoTestDoppia}
              title="Avvia una mano con coppia forzata dal sabot o prepara la prossima carta uguale per incatenare più Split"
            >
              {isMioTurno ? "Test: Prepara Doppia" : "Test Doppia"}
            </button>
          )}
        </footer>
      </main>
    </div>
  );
}

export default App;
