import { describe, it, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { avviaServerTest, attendiTavolo, connettiClient, chiudiTuttiSocket } from "./helpers/serverTest.mjs";

/**
 * Gioca una mano completa fino a `FINE_MANO` coordinando i client passati.
 * Ignora eventuali pacchetti residui della mano precedente verificando il cambio del sabot.
 *
 * @param {Array<{socket: import("socket.io-client").Socket, getStato: () => object | null}>} clients - Giocatori della stanza.
 * @param {"sta" | "chiama"} [azione="sta"] - Azione usata sui turni attivi.
 * @returns {Promise<object>} Lo stato finale `FINE_MANO`.
 */
function giocaUnaMano(clients, azione = "sta") {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      cleanup();
      reject(new Error("Mano non conclusa entro il timeout"));
    }, 5000);

    let terminata = false;
    const sabotIniziale = clients[0].getStato().numeroCarteMazzo;

    /**
     * Rimuove l'ascoltatore e il timer di sicurezza al termine della mano.
     */
    function cleanup() {
      clearTimeout(timer);
      clients[0].socket.off("tavolo:aggiornato", onStato);
    }

    /**
     * Reagisce a ogni aggiornamento del tavolo eseguendo l'azione sul client attualmente di turno.
     *
     * @param {object} stato - Stato aggiornato della stanza.
     */
    function onStato(stato) {
      if (terminata) return;
      if (stato.numeroCarteMazzo === sabotIniziale && stato.avvisoTavolo === null) return;

      if (stato.faseTavolo === "FINE_MANO") {
        terminata = true;
        cleanup();
        resolve(stato);
        return;
      }

      if (stato.faseTavolo === "IN_GIOCO") {
        const attivo = stato.giocatori[stato.indiceTurno];
        const clientAttivo = clients.find((c) => c.socket.id === attivo?.id);
        if (clientAttivo) {
          clientAttivo.socket.emit(azione === "chiama" ? "giocatore:chiama" : "giocatore:sta");
        }
      }
    }

    clients[0].socket.on("tavolo:aggiornato", onStato);
    clients[0].socket.emit("partita:inizia");
  });
}

describe("Multiplayer Socket.io (stanze, anti-cheat, turni, sabot, sicurezza test)", () => {
  let server;
  let sockets;

  beforeEach(async () => {
    sockets = [];
    // Server avviato senza ENABLE_TEST_EVENTS e con grace period ridotto per verificare rapidamente la rimozione definitiva
    server = await avviaServerTest({ env: { ENABLE_TEST_EVENTS: undefined, TEMPO_RICONNESSIONE_MS: "120" } });
  });

  afterEach(async () => {
    chiudiTuttiSocket(sockets);
    await server.chiudi();
  });

  it("suddivide 9 giocatori in 3 stanze (4+4+1), riutilizza posti/numeri ed elimina le stanze vuote", async () => {
    const clients = [];
    for (let i = 0; i < 9; i++) {
      clients.push(await connettiClient(server.url, sockets));
    }

    const room1 = clients.slice(0, 4);
    const room2 = clients.slice(4, 8);
    const room3 = clients.slice(8, 9);

    for (const c of room1) assert.equal(c.getStato().stanzaId, "stanza-1");
    for (const c of room2) assert.equal(c.getStato().stanzaId, "stanza-2");
    assert.equal(room3[0].getStato().stanzaId, "stanza-3");
    assert.equal(room1[0].getStato().giocatori.map((g) => g.posto).join(","), "1,2,3,4");
    assert.equal(room2[0].getStato().giocatori.map((g) => g.posto).join(","), "1,2,3,4");
    assert.equal(room3[0].getStato().numeroCarteMazzo, 312);

    // Riutilizzo posto libero #2 in stanza-2
    const waitRoom2 = attendiTavolo(room2[0].socket, (s) => s.giocatori.length === 3);
    room2[1].socket.disconnect();
    await waitRoom2;

    const nuovo = await connettiClient(server.url, sockets);
    assert.equal(nuovo.getStato().stanzaId, "stanza-2");
    const postoNuovo = nuovo.getStato().giocatori.find((g) => g.id === nuovo.socket.id);
    assert.equal(postoNuovo.posto, 2);
    assert.equal(nuovo.getStato().giocatori.map((g) => g.posto).join(","), "1,2,3,4");

    // Svuota tutte le stanze, attende la scadenza del grace period e verifica il riutilizzo di stanza-1
    chiudiTuttiSocket(sockets);
    await new Promise((r) => setTimeout(r, 250));

    const fresco = await connettiClient(server.url, sockets);
    assert.equal(fresco.getStato().stanzaId, "stanza-1");
    assert.equal(fresco.getStato().numeroStanza, 1);
    assert.equal(fresco.getStato().giocatori.length, 1);
    assert.equal(fresco.getStato().numeroCarteMazzo, 312);
  });

  it("applica anti-cheat, blocca mosse fuori turno, gestisce disconnessioni e ingresso a metà mano", async () => {
    const room = [];
    for (let i = 0; i < 4; i++) {
      room.push(await connettiClient(server.url, sockets));
    }

    // Eventi test/cheat spenti di default (punto 2)
    assert.equal(room[0].getStato().testEventsAbilitati, false);
    room[0].socket.emit("partita:testDoppia");
    await new Promise((r) => setTimeout(r, 80));
    assert.equal(room[0].getStato().faseTavolo, "ATTESA_GIOCATORI");
    assert.equal(room[0].getStato().numeroCarteMazzo, 312);

    // Verifica nickname normalizzato (trim + max 20 caratteri + fallback)
    const nomeP = attendiTavolo(
      room[0].socket,
      (s) => s.giocatori.find((g) => g.id === room[0].socket.id)?.nome === "12345678901234567890"
    );
    room[0].socket.emit("giocatore:impostaNome", "   12345678901234567890EXTRA   ");
    await nomeP;

    const resetNomeP = attendiTavolo(
      room[0].socket,
      (s) => s.giocatori.find((g) => g.id === room[0].socket.id)?.nome === "Giocatore 1"
    );
    room[0].socket.emit("giocatore:impostaNome", "   ");
    await resetNomeP;

    // Avvia mano (riprova se il tavolo chiude subito per 4 Blackjack naturali)
    let st = await new Promise((resolve) => {
      const p = attendiTavolo(room[0].socket, (s) => s.faseTavolo === "IN_GIOCO" || s.faseTavolo === "FINE_MANO");
      room[0].socket.emit("partita:inizia");
      p.then(resolve);
    });
    assert.equal("deck" in st, false);
    assert.equal(st.faseTavolo, "IN_GIOCO");
    assert.equal(st.carteBanco[0].card, "🂠");
    assert.equal(st.punteggioBanco, "?");

    // partita:inizia ignorato mentre la mano è in corso
    const sabotPrima = st.numeroCarteMazzo;
    room[0].socket.emit("partita:inizia");
    await new Promise((r) => setTimeout(r, 80));
    assert.equal(room[0].getStato().numeroCarteMazzo, sabotPrima);

    // Azioni fuori turno e giocatore:testPescaDoppia ignorate
    const idxAttivo = st.indiceTurno;
    const idxErrato = (idxAttivo + 1) % 4;
    room[idxErrato].socket.emit("giocatore:chiama");
    room[idxErrato].socket.emit("giocatore:sta");
    room[idxAttivo].socket.emit("giocatore:testPescaDoppia");
    await new Promise((r) => setTimeout(r, 80));
    assert.equal(room[0].getStato().indiceTurno, idxAttivo);
    assert.equal(room[0].getStato().numeroCarteMazzo, sabotPrima);

    // Disconnessione del giocatore precedente al turno attivo preserva indiceTurno sullo stesso giocatore
    const postoPrimoAttivo = st.giocatori[idxAttivo].posto;
    const primoAttivo = room.find((c) => c.socket.id === st.giocatori[idxAttivo].id);
    const dopoPrimoStaP = attendiTavolo(
      room[0].socket,
      (s) => s.indiceTurno !== idxAttivo || s.faseTavolo === "FINE_MANO"
    );
    primoAttivo.socket.emit("giocatore:sta");
    const dopoPrimoSta = await dopoPrimoStaP;

    if (dopoPrimoSta.faseTavolo === "IN_GIOCO") {
      const idAttivoOra = dopoPrimoSta.giocatori[dopoPrimoSta.indiceTurno].id;
      const osservatore = room.find((c) => c.socket.id === idAttivoOra);
      const dopoDiscP = attendiTavolo(osservatore.socket, (s) => s.giocatori.length === 3);
      primoAttivo.socket.disconnect();
      const dopoDisc = await dopoDiscP;
      assert.equal(dopoDisc.giocatori[dopoDisc.indiceTurno]?.id, idAttivoOra);

      // Ingresso a metà mano sul posto liberato: entra in ATTESA_PROSSIMA_MANO senza spostare il turno
      const mid = await connettiClient(server.url, sockets);
      const seatMid = mid.getStato().giocatori.find((g) => g.id === mid.socket.id);
      assert.equal(seatMid.posto, postoPrimoAttivo);
      assert.equal(seatMid.stato, "ATTESA_PROSSIMA_MANO");
      assert.equal(mid.getStato().giocatori[mid.getStato().indiceTurno]?.id, idAttivoOra);
    }
  });

  it("mantiene il sabot persistente tra le mani, rimescola a 0 e produce tutti gli esiti principali", async () => {
    const p1 = await connettiClient(server.url, sockets);
    const esitiVisti = new Set();
    let rimescolato = false;
    let precedente = p1.getStato().numeroCarteMazzo;

    for (let mano = 0; mano < 120 && (!rimescolato || esitiVisti.size < 6); mano++) {
      const fine = await giocaUnaMano([p1], mano % 2 === 0 ? "sta" : "chiama");
      assert.notEqual(fine.carteBanco[0].card, "🂠");
      assert.equal(typeof fine.punteggioBanco, "number");
      for (const h of fine.giocatori[0].mani) {
        esitiVisti.add(h.stato);
      }

      if (fine.avvisoTavolo || fine.numeroCarteMazzo > precedente) {
        rimescolato = true;
      } else {
        assert.ok(fine.numeroCarteMazzo < precedente, "Il sabot deve continuare a scalare tra le mani");
      }
      precedente = fine.numeroCarteMazzo;
    }

    assert.equal(rimescolato, true, "Il sabot da 6 mazzi deve rimescolarsi al termine delle carte");
    for (const esito of ["VITTORIA", "SCONFITTA", "PAREGGIO", "PLAYER_SBALLATO", "DEALER_SBALLATO", "BLACKJACK"]) {
      assert.equal(esitiVisti.has(esito), true, `Esito mancante nella sessione: ${esito}`);
    }
  });
});
