import names from '../data/items-es.json';

const NAMES = names as string[];

/** El último objeto de HeartGold y SoulSilver. */
export const ITEM_MAX = NAMES.length - 1;

/** Nombre en español de un objeto, por su número en los juegos de la cuarta generación, o null si no lo es. */
export function itemName(id: number): string | null {
  return Number.isInteger(id) && id > 0 ? NAMES[id] || null : null;
}
