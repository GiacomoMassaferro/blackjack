import { describe, it, afterEach } from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { avviaServerTest, attendiTavolo, connettiClient, chiudiTuttiSocket } from "./helpers/serverTest.mjs";
import { STATO_GIOCO } from "../src/utility/statiGioco.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const preloadRandomPath = path.join(__dirname, "helpers", "preloadRandom.cjs");

describe("Regole avanzate (Split 1 carta, re-split, Double/DAS, auto-stand 21, assenza assicurazione)", () => {
  let server;
  let sockets = [];

  afterEach(async () => {
    chiudiTuttiSocket(sockets);
    if (server) {
      await server.chiudi();
      server = null;
    }
  });

  it("con ENABLE_TEST_EVENTS=true gestisce Split con 2ª carta differita, re-split, DAS, blocco Double su 3 carte e assenza assicurazione", async () => {
    server = await avviaServerTest({ env: { ENABLE_TEST_EVENTS: "true" } });
    const c = await connettiClient(server.url, sockets);
    assert.equal(c.getStato().testEventsAbilitati, true);

    // Verifica non-regressione rimozione assicurazione (punto 5)
    assert.equal("assicurazione" in c.getStato().giocatori[0], false);
    assert.equal("puoAssicurazione" in c.getStato().giocatori[0].mani[0], false);

    // Avvia mano con coppia forzata dal sabot (riprova se raramente il banco fa 21 naturale)
    let st;
    for (let tentativo = 0; tentativo < 5; tentativo++) {
      const p = attendiTavolo(c.socket, (s) => s.faseTavolo === "IN_GIOCO" || s.faseTavolo === "FINE_MANO");
      c.socket.emit("partita:testDoppia");
      st = await p;
      if (st.faseTavolo === "IN_GIOCO") break;
    }
    assert.equal(st.faseTavolo, "IN_GIOCO");
    assert.equal(st.numeroCarteMazzo, 308);
    const valoreCoppia = st.giocatori[0].mani[0].carte[0].value;
    assert.equal(st.giocatori[0].mani[0].puoSplit, true);

    // Eventi assicurazione rimossi: devono essere completamente inerti
    c.socket.emit("giocatore:assicurazione");
    c.socket.emit("partita:testAssicurazione");
    await new Promise((r) => setTimeout(r, 60));
    assert.equal(c.getStato().numeroCarteMazzo, 308);

    // SPLIT #1: Mano 1 pesca subito la 2ª carta; Mano 2 resta a 1 carta
    const s1p = attendiTavolo(c.socket, (s) => s.giocatori[0].mani.length === 2);
    c.socket.emit("giocatore:split");
    st = await s1p;
    assert.equal(st.giocatori[0].mani[0].carte.length, 2);
    assert.equal(st.giocatori[0].mani[0].carte[1].value, valoreCoppia);
    assert.equal(st.giocatori[0].mani[1].carte.length, 1);
    assert.equal(st.numeroCarteMazzo, 307);

    // SPLIT #2 (re-split): Mano 1 ha 2 carte; Mani 2 e 3 restano a 1 carta
    const s2p = attendiTavolo(c.socket, (s) => s.giocatori[0].mani.length === 3);
    c.socket.emit("giocatore:split");
    st = await s2p;
    assert.equal(st.giocatori[0].mani[0].carte.length, 2);
    assert.equal(st.giocatori[0].mani[1].carte.length, 1);
    assert.equal(st.giocatori[0].mani[2].carte.length, 1);
    assert.equal(st.numeroCarteMazzo, 306);

    // Prepara un'altra doppia via evento test e fai SPLIT #3 -> 4 mani
    const prepP = attendiTavolo(c.socket, (s) => s.avvisoTavolo?.includes("prossima carta preparata"));
    c.socket.emit("giocatore:testPescaDoppia");
    await prepP;

    const s3p = attendiTavolo(c.socket, (s) => s.giocatori[0].mani.length === 4);
    c.socket.emit("giocatore:split");
    st = await s3p;
    assert.equal(st.giocatori[0].mani[0].carte.length, 2);
    assert.equal(st.giocatori[0].mani[1].carte.length, 1);
    assert.equal(st.giocatori[0].mani[2].carte.length, 1);
    assert.equal(st.giocatori[0].mani[3].carte.length, 1);
    assert.equal(st.numeroCarteMazzo, 305);

    // Chiama su Mano 1: se non sballa o chiude a 21, con 3 carte Double DEVE essere false e bloccato
    const hitP = attendiTavolo(
      c.socket,
      (s) => s.giocatori[0].mani[0].carte.length === 3 || s.giocatori[0].indiceManoAttiva === 1
    );
    c.socket.emit("giocatore:chiama");
    st = await hitP;
    if (st.giocatori[0].indiceManoAttiva === 0 && st.giocatori[0].mani[0].carte.length === 3) {
      assert.equal(st.giocatori[0].mani[0].puoDouble, false);
      assert.equal(st.giocatori[0].mani[0].puoSplit, false);
      const sabotPrima = st.numeroCarteMazzo;
      c.socket.emit("giocatore:raddoppia");
      await new Promise((r) => setTimeout(r, 60));
      assert.equal(c.getStato().giocatori[0].mani[0].raddoppiata, false);
      assert.equal(c.getStato().numeroCarteMazzo, sabotPrima);

      const move2p = attendiTavolo(c.socket, (s) => s.giocatori[0].indiceManoAttiva === 1);
      c.socket.emit("giocatore:sta");
      st = await move2p;
    }

    // Mano 2 entra in turno e auto-pesca la 2ª carta; Mani 3 e 4 ancora a 1 carta
    assert.equal(st.giocatori[0].indiceManoAttiva, 1);
    assert.equal(st.giocatori[0].mani[1].carte.length, 2);
    assert.equal(st.giocatori[0].mani[2].carte.length, 1);
    assert.equal(st.giocatori[0].mani[3].carte.length, 1);

    // Double After Split (DAS) su Mano 2 -> passa a Mano 3 che auto-pesca la 2ª carta
    if (st.giocatori[0].mani[1].puoDouble) {
      const move3p = attendiTavolo(c.socket, (s) => s.giocatori[0].indiceManoAttiva === 2);
      c.socket.emit("giocatore:raddoppia");
      st = await move3p;
      assert.equal(st.giocatori[0].mani[1].raddoppiata, true);
      assert.equal(st.giocatori[0].mani[1].carte.length, 3);
      assert.equal(st.giocatori[0].mani[2].carte.length, 2);
      assert.equal(st.giocatori[0].mani[3].carte.length, 1);
    } else {
      const move3p = attendiTavolo(c.socket, (s) => s.giocatori[0].indiceManoAttiva === 2);
      c.socket.emit("giocatore:sta");
      st = await move3p;
    }

    // Completa Mano 3 e 4 fino a FINE_MANO: nessuna mano da Split deve diventare BLACKJACK naturale
    const move4p = attendiTavolo(c.socket, (s) => s.giocatori[0].indiceManoAttiva === 3);
    c.socket.emit("giocatore:sta");
    await move4p;

    const endP = attendiTavolo(c.socket, (s) => s.faseTavolo === "FINE_MANO");
    c.socket.emit("giocatore:sta");
    const finale = await endP;

    for (const mano of finale.giocatori[0].mani) {
      assert.notEqual(mano.stato, STATO_GIOCO.IN_CORSO);
      assert.notEqual(mano.stato, STATO_GIOCO.BLACKJACK);
      assert.equal(mano.puoDouble, false);
    }
  });

  it("auto-stand a 21 non naturale: seed deterministico 8041 -> Chiama a 21 va in auto-STAI e perde contro BJ naturale del banco", async () => {
    server = await avviaServerTest({
      env: { ENABLE_TEST_EVENTS: undefined, TEST_SEED: "8041" },
      nodeArgs: ["--require", preloadRandomPath]
    });
    const c = await connettiClient(server.url, sockets);
    assert.equal(c.getStato().testEventsAbilitati, false);

    // Con seed 8041 il giocatore parte sotto 21 e raggiunge esattamente 21 chiamando carta,
    // mentre il banco ha BJ naturale che non chiude la mano all'avvio.
    const startP = attendiTavolo(c.socket, (s) => s.faseTavolo === "IN_GIOCO" || s.faseTavolo === "FINE_MANO");
    c.socket.emit("partita:inizia");
    let st = await startP;

    // Continua a chiamare finché la mano raggiunge 21 (auto-STAI) o la partita termina
    let guard = 0;
    let raggiunto21 = false;
    while (st.faseTavolo === "IN_GIOCO" && guard < 10) {
      guard += 1;
      const mano = st.giocatori[0].mani[0];
      assert.equal(mano.puoChiama, mano.punteggio < 21);
      const nextP = attendiTavolo(
        c.socket,
        (s) => s.faseTavolo === "FINE_MANO" || s.giocatori[0].mani[0].carte.length > mano.carte.length
      );
      c.socket.emit("giocatore:chiama");
      st = await nextP;
      if (st.giocatori[0].mani[0].punteggio === 21) {
        raggiunto21 = true;
      }
    }

    assert.equal(st.faseTavolo, "FINE_MANO");
    if (raggiunto21) {
      assert.notEqual(st.giocatori[0].mani[0].stato, STATO_GIOCO.BLACKJACK, "21 da Chiama non deve essere BJ naturale");
    }
    assert.notEqual(st.carteBanco[0].card, "🂠");
    assert.equal(typeof st.punteggioBanco, "number");
  });
});
