import { describe, it } from "node:test";
import assert from "node:assert/strict";
import nuovoMazzo from "../src/utility/nuovoMazzo.js";
import calcolaPunteggio from "../src/utility/calcolaPunteggio.js";
import { STATO_GIOCO, FASE_TAVOLO, messaggiEsito, etichetteStato } from "../src/utility/statiGioco.js";
import {
  creaManoVuota,
  puoFareSplit,
  puoFareDouble,
  puoFareStai,
  puoFareChiama
} from "../src/utility/regoleMano.js";

describe("nuovoMazzo", () => {
  it("genera di default 6 mazzi (312 carte) con 6 copie per ciascuna carta unica", () => {
    const sabot = nuovoMazzo();
    assert.equal(sabot.length, 312);

    const conteggi = new Map();
    for (const carta of sabot) {
      conteggi.set(carta.card, (conteggi.get(carta.card) ?? 0) + 1);
      assert.equal(typeof carta.value, "number");
      assert.ok(carta.value >= 2 && carta.value <= 11);
    }

    assert.equal(conteggi.size, 52);
    for (const [nomeCarta, totale] of conteggi.entries()) {
      assert.equal(totale, 6, `La carta ${nomeCarta} deve comparire 6 volte`);
    }
  });

  it("rispetta il parametro numeroMazzi personalizzato", () => {
    assert.equal(nuovoMazzo(1).length, 52);
    assert.equal(nuovoMazzo(2).length, 104);
  });
});

describe("calcolaPunteggio", () => {
  it("calcola correttamente mani vuote, blackjack, assi multipli, figure, sballo e carte coperte", () => {
    assert.equal(calcolaPunteggio([]), 0);
    assert.equal(calcolaPunteggio([{ card: "A♠", value: 11 }, { card: "K♥", value: 10 }]), 21);
    assert.equal(calcolaPunteggio([{ card: "A♠", value: 11 }, { card: "A♥", value: 11 }]), 12);
    assert.equal(
      calcolaPunteggio([{ card: "A♠", value: 11 }, { card: "A♥", value: 11 }, { card: "9♦", value: 9 }]),
      21
    );
    assert.equal(
      calcolaPunteggio([
        { card: "A♠", value: 11 },
        { card: "A♥", value: 11 },
        { card: "A♦", value: 11 },
        { card: "K♣", value: 10 }
      ]),
      13
    );
    assert.equal(
      calcolaPunteggio([{ card: "10♠", value: 10 }, { card: "9♥", value: 9 }, { card: "5♦", value: 5 }]),
      24
    );
    assert.equal(calcolaPunteggio([{ card: "🂠", value: 0 }, { card: "7♣", value: 7 }]), 7);
  });
});

describe("statiGioco", () => {
  it("espone tutte le costanti, i messaggi di esito e le etichette intermedie", () => {
    assert.equal(FASE_TAVOLO.ATTESA_GIOCATORI, "ATTESA_GIOCATORI");
    assert.equal(FASE_TAVOLO.IN_GIOCO, "IN_GIOCO");
    assert.equal(FASE_TAVOLO.TURNO_BANCO, "TURNO_BANCO");
    assert.equal(FASE_TAVOLO.FINE_MANO, "FINE_MANO");

    assert.equal(typeof messaggiEsito[STATO_GIOCO.VITTORIA], "string");
    assert.equal(typeof messaggiEsito[STATO_GIOCO.SCONFITTA], "string");
    assert.equal(typeof messaggiEsito[STATO_GIOCO.PAREGGIO], "string");
    assert.equal(typeof messaggiEsito[STATO_GIOCO.BLACKJACK], "string");
    assert.equal(typeof messaggiEsito[STATO_GIOCO.PLAYER_SBALLATO], "string");
    assert.equal(typeof messaggiEsito[STATO_GIOCO.DEALER_SBALLATO], "string");

    assert.equal(typeof etichetteStato[STATO_GIOCO.STAI], "string");
    assert.equal(typeof etichetteStato[STATO_GIOCO.ATTESA_PROSSIMA_MANO], "string");
  });
});

describe("regoleMano", () => {
  it("creaManoVuota inizializza correttamente i flag base", () => {
    const mano = creaManoVuota();
    assert.deepEqual(mano, {
      carte: [],
      punteggio: 0,
      stato: STATO_GIOCO.IN_CORSO,
      raddoppiata: false,
      daSplit: false
    });
  });

  it("puoFareSplit accetta solo 2 carte di rango identico e rifiuta misti da 10", () => {
    assert.equal(puoFareSplit([{ card: "8♠", value: 8 }, { card: "8♥", value: 8 }]), true);
    assert.equal(puoFareSplit([{ card: "10♠", value: 10 }, { card: "10♥", value: 10 }]), true);
    assert.equal(puoFareSplit([{ card: "J♠", value: 10 }, { card: "J♦", value: 10 }]), true);
    assert.equal(puoFareSplit([{ card: "Q♠", value: 10 }, { card: "Q♣", value: 10 }]), true);
    assert.equal(puoFareSplit([{ card: "K♠", value: 10 }, { card: "K♥", value: 10 }]), true);
    assert.equal(puoFareSplit([{ card: "A♠", value: 11 }, { card: "A♦", value: 11 }]), true);

    assert.equal(puoFareSplit([{ card: "K♠", value: 10 }, { card: "Q♥", value: 10 }]), false);
    assert.equal(puoFareSplit([{ card: "10♠", value: 10 }, { card: "J♥", value: 10 }]), false);
    assert.equal(puoFareSplit([{ card: "8♠", value: 8 }, { card: "9♥", value: 9 }]), false);
    assert.equal(puoFareSplit([{ card: "8♠", value: 8 }]), false);
    assert.equal(
      puoFareSplit([
        { card: "8♠", value: 8 },
        { card: "8♥", value: 8 },
        { card: "8♦", value: 8 }
      ]),
      false
    );
  });

  it("puoFareDouble è consentito solo con esattamente 2 carte e mano non già raddoppiata", () => {
    assert.equal(puoFareDouble({ carte: [{ card: "5♠", value: 5 }, { card: "6♥", value: 6 }], raddoppiata: false }), true);
    assert.equal(puoFareDouble({ carte: [{ card: "5♠", value: 5 }, { card: "6♥", value: 6 }], raddoppiata: true }), false);
    assert.equal(
      puoFareDouble({
        carte: [{ card: "5♠", value: 5 }, { card: "6♥", value: 6 }, { card: "2♦", value: 2 }],
        raddoppiata: false
      }),
      false
    );
    assert.equal(puoFareDouble({ carte: [{ card: "5♠", value: 5 }], raddoppiata: false }), false);
  });

  it("puoFareStai richiede almeno 2 carte", () => {
    assert.equal(puoFareStai({ carte: [] }), false);
    assert.equal(puoFareStai({ carte: [{ card: "8♠", value: 8 }] }), false);
    assert.equal(puoFareStai({ carte: [{ card: "8♠", value: 8 }, { card: "5♥", value: 5 }] }), true);
    assert.equal(
      puoFareStai({ carte: [{ card: "8♠", value: 8 }, { card: "5♥", value: 5 }, { card: "2♦", value: 2 }] }),
      true
    );
  });

  it("puoFareChiama è vero solo finché il punteggio è strettamente minore di 21", () => {
    assert.equal(puoFareChiama({ carte: [{ card: "10♠", value: 10 }, { card: "9♥", value: 9 }] }), true);
    assert.equal(puoFareChiama({ carte: [{ card: "10♠", value: 10 }, { card: "A♥", value: 11 }] }), false);
    assert.equal(
      puoFareChiama({ carte: [{ card: "7♠", value: 7 }, { card: "7♥", value: 7 }, { card: "7♦", value: 7 }] }),
      false
    );
    assert.equal(
      puoFareChiama({ carte: [{ card: "10♠", value: 10 }, { card: "9♥", value: 9 }, { card: "5♦", value: 5 }] }),
      false
    );
  });
});
