import names from '../data/abilities-es.json';

const NAMES = names as string[];

/** Nombre en español de una habilidad (1–164, hasta la 5.ª generación), o null si no lo es. */
export function abilityName(id: number): string | null {
  return Number.isInteger(id) && id > 0 ? NAMES[id] || null : null;
}
