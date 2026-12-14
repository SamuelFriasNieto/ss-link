import names from '../data/moves-es.json';

const NAMES = names as string[];

/** El último movimiento de la cuarta generación. */
export const MOVE_MAX = NAMES.length - 1;

/** Nombre en español de un movimiento, por su número, o null si no lo es. */
export function moveName(id: number): string | null {
  return Number.isInteger(id) && id > 0 ? NAMES[id] || null : null;
}
