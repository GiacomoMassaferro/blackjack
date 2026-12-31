import { describe, it, afterEach } from "node:test";
import assert from "node:assert/strict";
import { avviaServerTest, attendiTavolo, connettiClient, chiudiTuttiSocket } from "./helpers/serverTest.mjs";

describe("Punto 6 — Riconnessione con sessionId (grace 30s) e timer turno 10s", () => {
  let server;
  let sockets = [];

  afterEach(async () => {
    chiudiTuttiSocket(sockets);
    if (server) {
      await server.chiudi();
      server = null;
    }
  });

  it("riconnessione con stesso sessionId entro 30s ripristina stanza, posto e carte", async () => {
    server = await avviaServerTest();
    const p1 = await connettiClient(server.url, sockets, { sessionId: "sess-alice" });
    const p2 = await connettiClient(server.url, sockets, { sessionId: "sess-marco" });

    assert.equal(p1.getStato().stanzaId, "stanza-1");
    assert.equal(p1.getStato().prossimaManoDurataMs, 60000);
    assert.ok(p1.getStato().prossimaManoAlle > Date.now());

    const startP = attendiTavolo(p1.socket, (s) => s.faseTavolo === "IN_GIOCO" || s.faseTavolo === "FINE_MANO");
    p1.socket.emit("partita:inizia");
    const inizio = await startP;
    assert.equal(inizio.faseTavolo, "IN_GIOCO");
    assert.equal(inizio.turnoDurataMs, 10000);
    assert.ok(inizio.turnoScadeAlle > Date.now());

    const cartePrima = inizio.giocatori[0].mani[0].carte;
    const postoPrima = inizio.giocatori[0].posto;

    // Disconnette Alice: deve restare seduta con connesso=false (grace period 30s)
    const offP = attendiTavolo(p2.socket, (s) => s.giocatori.find((g) => g.posto === postoPrima)?.connesso === false);
    p1.socket.disconnect();
    const dopoOff = await offP;
    assert.equal(dopoOff.giocatori.length, 2);

    // Riconnessione con stesso sessionId: rientra nello stesso posto con le stesse carte
    const p1Back = await connettiClient(server.url, sockets, { sessionId: "sess-alice" });
    const seatBack = p1Back.getStato().giocatori.find((g) => g.id === p1Back.socket.id);
    assert.equal(p1Back.getStato().stanzaId, "stanza-1");
    assert.equal(p1Back.getStato().giocatori.length, 2);
    assert.equal(seatBack.posto, postoPrima);
    assert.equal(seatBack.connesso, true);
    assert.deepEqual(seatBack.mani[0].carte, cartePrima);
  });

  it("un giocatore disconnesso salta la mano successiva all'avvio della nuova partita", async () => {
    server = await avviaServerTest();
    const p1 = await connettiClient(server.url, sockets, { sessionId: "sess-1" });
    const p2 = await connettiClient(server.url, sockets, { sessionId: "sess-2" });

    const offP = attendiTavolo(p1.socket, (s) => s.giocatori.find((g) => g.posto === 2)?.connesso === false);
    p2.socket.disconnect();
    await offP;

    const startP = attendiTavolo(p1.socket, (s) => s.faseTavolo === "IN_GIOCO" || s.faseTavolo === "FINE_MANO");
    p1.socket.emit("partita:inizia");
    const st = await startP;

    const seat1 = st.giocatori.find((g) => g.posto === 1);
    const seat2 = st.giocatori.find((g) => g.posto === 2);
    assert.equal(seat1.mani[0].carte.length, 2);
    assert.equal(seat2.mani[0].carte.length, 0);
    assert.equal(seat2.mani[0].stato, "ATTESA_PROSSIMA_MANO");
  });
});
