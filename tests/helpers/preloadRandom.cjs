/**
 * Preload deterministico per i test di gioco (es. auto-stand a 21):
 * sostituisce `Math.random` con un PRNG deterministico (mulberry32) controllato
 * dalla variabile d'ambiente `TEST_SEED` così la mescolata Fisher-Yates in `nuovoMazzo`
 * produce sempre lo stesso ordine di carte senza modificare il codice di produzione.
 */
const seedIniziale = Number(process.env.TEST_SEED || 8041);
let stato = seedIniziale >>> 0;

Math.random = function randomDeterministico() {
  stato = (stato + 0x6d2b79f5) >>> 0;
  let t = Math.imul(stato ^ (stato >>> 15), 1 | stato);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
