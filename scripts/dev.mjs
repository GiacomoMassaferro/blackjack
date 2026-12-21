import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");
const serverEntry = path.join(rootDir, "server", "server.js");
const viteEntry = path.join(rootDir, "node_modules", "vite", "bin", "vite.js");

const processi = [];
let inChiusura = false;

/**
 * Inoltra le righe di output di un processo figlio prefissandole con un'etichetta leggibile.
 *
 * @param {import("node:stream").Readable} stream - Stream stdout o stderr del processo.
 * @param {string} etichetta - Prefisso da anteporre a ogni riga (es. "SERVER" o "CLIENT").
 * @param {NodeJS.WriteStream} destinazione - Stream di uscita del processo padre.
 */
function inoltraOutput(stream, etichetta, destinazione) {
  let buffer = "";
  stream.setEncoding("utf8");
  stream.on("data", (chunk) => {
    buffer += chunk;
    const righe = buffer.split(/\r?\n/);
    buffer = righe.pop() ?? "";
    for (const riga of righe) {
      if (riga.length > 0) {
        destinazione.write(`[${etichetta}] ${riga}\n`);
      }
    }
  });
  stream.on("end", () => {
    if (buffer.length > 0) {
      destinazione.write(`[${etichetta}] ${buffer}\n`);
    }
  });
}

/**
 * Termina in modo pulito tutti i processi avviati (server Socket.io e client Vite).
 *
 * @param {number} [codiceUscita=0] - Codice di uscita del launcher principale.
 */
function chiudiTutto(codiceUscita = 0) {
  if (inChiusura) return;
  inChiusura = true;

  for (const proc of processi) {
    if (!proc.killed) {
      proc.kill();
    }
  }
  process.exit(codiceUscita);
}

/**
 * Avvia un processo Node.js figlio con output prefissato e gestione dell'uscita.
 *
 * @param {string} etichetta - Nome del servizio ("SERVER" o "CLIENT").
 * @param {string[]} args - Argomenti passati all'eseguibile Node.js.
 * @returns {import("node:child_process").ChildProcess} Istanza del processo avviato.
 */
function avviaProcesso(etichetta, args) {
  const proc = spawn(process.execPath, args, {
    cwd: rootDir,
    stdio: ["ignore", "pipe", "pipe"]
  });

  inoltraOutput(proc.stdout, etichetta, process.stdout);
  inoltraOutput(proc.stderr, etichetta, process.stderr);

  proc.on("exit", (code) => {
    if (!inChiusura) {
      process.stderr.write(`[${etichetta}] terminato con codice ${code ?? 0}. Chiusura...\n`);
      chiudiTutto(code ?? 0);
    }
  });

  processi.push(proc);
  return proc;
}

// Gestione segnali di interruzione (Ctrl+C o terminazione)
process.on("SIGINT", () => chiudiTutto(0));
process.on("SIGTERM", () => chiudiTutto(0));

// Eventuali argomenti extra passati a `pnpm dev -- ...` vengono inoltrati a Vite
const argomentiVite = process.argv.slice(2);

// Avvio simultaneo del server Socket.io e del frontend Vite
avviaProcesso("SERVER", [serverEntry]);
avviaProcesso("CLIENT", [viteEntry, ...argomentiVite]);
