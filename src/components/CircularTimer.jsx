import { useEffect, useState } from "react";

/**
 * Timer circolare con progress bar radiale (`conic-gradient`) e numero di secondi al centro.
 * Cambia colore progressivamente verso il rosso man mano che il tempo residuo si avvicina a zero.
 *
 * @param {{scadeAlle: number | null, durataMs: number, label?: string, size?: "md" | "sm"}} props - Configurazione del timer.
 * @returns {JSX.Element | null} Elemento JSX del timer circolare, oppure null se non attivo.
 */
export default function CircularTimer({ scadeAlle, durataMs, label, size = "md" }) {
  const [rimanentiMs, setRimanentiMs] = useState(() =>
    scadeAlle ? Math.max(0, scadeAlle - Date.now()) : 0
  );

  useEffect(() => {
    if (!scadeAlle) {
      return undefined;
    }

    /**
     * Aggiorna il tempo residuo in millisecondi per una barra progressiva fluida.
     */
    function aggiorna() {
      setRimanentiMs(Math.max(0, scadeAlle - Date.now()));
    }

    aggiorna();
    const intervallo = setInterval(aggiorna, 80);
    return () => clearInterval(intervallo);
  }, [scadeAlle]);

  if (!scadeAlle || durataMs <= 0) {
    return null;
  }

  const ratio = Math.min(1, Math.max(0, rimanentiMs / durataMs));
  const secondi = Math.max(0, Math.ceil(rimanentiMs / 1000));
  const gradi = ratio * 360;

  // Hue interpolato da verde (120) -> giallo/oro (48) -> rosso (0) avvicinandosi allo scadere
  const hue = Math.round(ratio * 120);
  const colore = `hsl(${hue}, 88%, 52%)`;

  return (
    <div className={`circular-timer-wrap circular-timer-${size}`} role="timer" aria-live="polite">
      <div
        className="circular-timer-ring"
        style={{
          background: `conic-gradient(${colore} ${gradi}deg, rgba(255, 255, 255, 0.14) ${gradi}deg)`
        }}
      >
        <div className="circular-timer-inner">
          <strong className="circular-timer-value" style={{ color: colore }}>
            {secondi}
          </strong>
        </div>
      </div>
      {label && <span className="circular-timer-label">{label}</span>}
    </div>
  );
}
