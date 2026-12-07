import names from '../data/species-es.json';

const NAMES = names as string[];

/** Nombre en español de una especie (1–493), o `#id` si no se conoce. */
export function speciesName(id: number): string {
  return (id > 0 && NAMES[id]) || `#${id}`;
}
