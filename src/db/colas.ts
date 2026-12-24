import type { Queue } from "pg-boss";

const comun = {
  // Sin latido, un trabajo caído espera a vencer. Vence después que la llamada a Claude, que tarda 8 min como mucho.
  heartbeatSeconds: 30,
  expireInSeconds: 40 * 60,
  retryLimit: 4,
  retryDelay: 5,
  retryBackoff: true,
  deleteAfterSeconds: 24 * 3600,
};

export const COLAS: Queue[] = [
  /** Lo que hizo caer el proceso una y otra vez: se marca como fallo para que no quede "leyendo". */
  { name: "abandonados", ...comun },
  { name: "leer", policy: "exclusive", deadLetter: "abandonados", ...comun },
  /** Relectura y revisión: por solicitud, una en curso y otra esperando. */
  { name: "repasar", policy: "stately", deadLetter: "abandonados", ...comun },
  { name: "purgar", policy: "exclusive", ...comun },
];
