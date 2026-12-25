import names from '../data/moves-es.json';

const NAMES = names as string[];

/** Nombre en español de un movimiento, por su número (hasta la 5.ª generación), o null si no lo es. */
export function moveName(id: number): string | null {
  return Number.isInteger(id) && id > 0 ? NAMES[id] || null : null;
}
