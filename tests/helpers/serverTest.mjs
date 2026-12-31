import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { io } from "socket.io-client";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..", "..");
const serverEntry = path.join(rootDir, "server", "server.js");

/**
 * Avvia un'istanza isolata di `server/server.js` su porta effimera (`PORT=0`).
 * Evita collisioni con un eventuale `pnpm dev` già attivo e restituisce un metodo `chiudi()`
 * per terminare il processo in modo pulito al termine della suite.
 *
 * @param {object} [opzioni={}] - Opzioni di avvio del server di test.
 * @param {Record<string, string | undefined>} [opzioni.env] - Variabili d'ambiente aggiuntive (es. `ENABLE_TEST_EVENTS`).
 * @param {string[]} [opzioni.nodeArgs] - Argomenti extra per Node.js (es. `--require` per preload deterministico).
 * @returns {Promise<{url: string, port: number, chiudi: () => Promise<void>}>} Riferimento al server avviato.
 */
export async function avviaServerTest({ env = {}, nodeArgs = [] } = {}) {
  const procEnv = { ...process.env, PORT: "0", ...env };
  const proc = spawn(process.execPath, [...nodeArgs, serverEntry], {
    cwd: rootDir,
    env: procEnv,
    stdio: ["ignore", "pipe", "pipe"]
  });

  let stderr = "";
  proc.stderr.setEncoding("utf8");
  proc.stderr.on("data", (chunk) => {
    stderr += chunk;
  });

  const url = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      proc.kill();
      reject(new Error(`Timeout avvio server di test. stderr: ${stderr}`));
    }, 6000);

    let buffer = "";
    proc.stdout.setEncoding("utf8");
    proc.stdout.on("data", (chunk) => {
      buffer += chunk;
      const match = buffer.match(/http:\/\/localhost:(\d+)/);
      if (match) {
        clearTimeout(timer);
        resolve(match[0]);
      }
    });

    proc.once("exit", (code) => {
      clearTimeout(timer);
      reject(new Error(`Server di test terminato prematuramente (codice ${code}). stderr: ${stderr}`));
    });
  });

  const port = Number(new URL(url).port);

  /**
   * Termina il processo figlio del server di test attendendone la chiusura effettiva.
   *
   * @returns {Promise<void>}
   */
  async function chiudi() {
    if (proc.exitCode !== null) return;
    await new Promise((resolve) => {
      proc.once("exit", () => resolve());
      proc.kill();
      // Sicurezza: se non termina rapidamente, forza chiusura senza bloccare il runner
      setTimeout(resolve, 1500).unref();
    });
  }

  return { url, port, chiudi };
}

/**
 * Attende il primo evento `tavolo:aggiornato` che soddisfa un predicato dato.
 *
 * @param {import("socket.io-client").Socket} socket - Connessione client Socket.io.
 * @param {(stato: object) => boolean} [predicato] - Condizione di uscita.
 * @param {number} [timeoutMs=5000] - Tempo massimo di attesa in millisecondi.
 * @returns {Promise<object>} Lo stato del tavolo ricevuto.
 */
export function attendiTavolo(socket, predicato = () => true, timeoutMs = 5000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.off("tavolo:aggiornato", handler);
      reject(new Error(`Timeout (${timeoutMs} ms) in attesa di tavolo:aggiornato`));
    }, timeoutMs);

    /**
     * Valuta ogni aggiornamento ricevuto finché il predicato non risulta vero.
     *
     * @param {object} stato - Stato del tavolo emesso dal server.
     */
    function handler(stato) {
      if (predicato(stato)) {
        clearTimeout(timer);
        socket.off("tavolo:aggiornato", handler);
        resolve(stato);
      }
    }

    socket.on("tavolo:aggiornato", handler);
  });
}

/**
 * Crea e connette un client Socket.io al server di test attendendo il primo stato del tavolo.
 *
 * @param {string} url - URL base del server di test (es. `http://localhost:54321`).
 * @param {import("socket.io-client").Socket[]} registro - Elenco in cui registrare il socket per cleanup automatico.
 * @param {object} [auth] - Dati di handshake opzionali (es. `{ sessionId }`).
 * @returns {Promise<{socket: import("socket.io-client").Socket, getStato: () => object | null}>} Handle del client connesso.
 */
export async function connettiClient(url, registro, auth = undefined) {
  const socket = io(url, { forceNew: true, transports: ["websocket"], auth });
  registro.push(socket);

  let ultimoStato = null;
  socket.on("tavolo:aggiornato", (stato) => {
    ultimoStato = stato;
  });

  const primoStato = attendiTavolo(socket, () => true);
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("Timeout connessione socket")), 5000);
    socket.once("connect", () => {
      clearTimeout(timer);
      resolve();
    });
    socket.once("connect_error", (err) => {
      clearTimeout(timer);
      reject(err);
    });
  });

  await primoStato;
  return { socket, getStato: () => ultimoStato };
}

/**
 * Disconnette in sicurezza tutti i socket registrati da un test.
 *
 * @param {import("socket.io-client").Socket[]} registro - Elenco dei socket da chiudere.
 */
export function chiudiTuttiSocket(registro) {
  for (const socket of registro) {
    if (socket.connected) {
      socket.disconnect();
    } else {
      socket.close();
    }
  }
  registro.length = 0;
}
