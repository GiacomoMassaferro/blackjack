import { describe, it, afterEach } from "node:test";
import assert from "node:assert/strict";
import { avviaServerTest, connettiClient, chiudiTuttiSocket } from "./helpers/serverTest.mjs";

describe("Punto 7 — Deploy online (PORT, CORS_ORIGIN, serving dist/ con Express 5)", () => {
  let server;
  let sockets = [];

  afterEach(async () => {
    chiudiTuttiSocket(sockets);
    if (server) {
      await server.chiudi();
      server = null;
    }
  });

  it("serve dist/index.html su GET / e fallback SPA, e accetta Socket.io sulla stessa porta", async () => {
    server = await avviaServerTest({
      env: {
        NODE_ENV: "production",
        CORS_ORIGIN: "https://esempio-ok.it"
      }
    });

    const resRoot = await fetch(server.url);
    assert.equal(resRoot.status, 200);
    const htmlRoot = await resRoot.text();
    assert.match(htmlRoot, /<div id="root"><\/div>/);

    const resSpa = await fetch(`${server.url}/stanza-inesistente`);
    assert.equal(resSpa.status, 200);
    const htmlSpa = await resSpa.text();
    assert.match(htmlSpa, /<div id="root"><\/div>/);

    // Verifica CORS consentito vs bloccato
    const resOk = await fetch(server.url, {
      headers: { Origin: "https://esempio-ok.it" }
    });
    assert.equal(resOk.headers.get("access-control-allow-origin"), "https://esempio-ok.it");

    const resNo = await fetch(server.url, {
      headers: { Origin: "https://origine-non-autorizzata.it" }
    });
    assert.equal(resNo.headers.get("access-control-allow-origin"), null);

    // Socket.io funziona sulla stessa porta del server statico
    const c = await connettiClient(server.url, sockets);
    assert.equal(c.getStato().stanzaId, "stanza-1");
  });
});
