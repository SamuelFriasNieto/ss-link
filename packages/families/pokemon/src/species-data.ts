import { MAX_SPECIES } from './gen4/pk4';
import type { Generation } from './generation';

/** Un dato por especie y, solo de las que tienen formas con datos propios, los de las formas 1, 2… (`scripts/gen-base-stats.mjs`). */
export interface SpeciesTable<T> {
  species: (T | null)[];
  forms: Record<string, T[]>;
}

/**
 * El dato de una especie y su forma en esa generación. Una forma sin datos propios o desconocida da los de la especie; una
 * especie que no existe, null. Si se omite la generación o se indica la cuarta, las especies de Teselia usan la tabla
 * de quinta. X e Y usan su propia tabla para todas las especies.
 */
export function speciesData<T>(tables: Record<Generation, SpeciesTable<T>>, species: number, form: number, generation: Generation): T | null {
  const table = tables[generation === 4 && species > MAX_SPECIES ? 5 : generation];
  return (form > 0 && table.forms[species]?.[form - 1]) || table.species[species] || null;
}
