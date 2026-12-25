import { MAX_SPECIES } from './gen4/pk4';
import type { Generation } from './generation';

/** Un dato por especie y, solo de las que tienen formas con datos propios, los de las formas 1, 2… (`scripts/gen-base-stats.mjs`). */
export interface SpeciesTable<T> {
  species: (T | null)[];
  forms: Record<string, T[]>;
}

/**
 * El dato de una especie y su forma en esa generación. Una forma sin datos propios o desconocida da los de la especie; una
 * especie que no existe, null. Las especies de Teselia salen siempre de la tabla de la 5.ª; en las demás, entre las dos solo
 * cambian los tipos de las formas de Rotom y de Arceus.
 */
export function speciesData<T>(tables: Record<Generation, SpeciesTable<T>>, species: number, form: number, generation: Generation): T | null {
  const table = tables[species > MAX_SPECIES ? 5 : generation];
  return (form > 0 && table.forms[species]?.[form - 1]) || table.species[species] || null;
}
