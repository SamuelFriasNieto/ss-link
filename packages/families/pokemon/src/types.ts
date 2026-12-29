import gen4 from '../data/types-gen4.json';
import gen6 from '../data/types-gen6.json';
import gen5 from '../data/types-gen5.json';
import type { MoveType } from './capabilities';
import type { Generation } from './generation';
import { speciesData, type SpeciesTable } from './species-data';

const TABLES = { 4: gen4, 5: gen5, 6: gen6 } as unknown as Record<Generation, SpeciesTable<MoveType[]>>;

/**
 * Los tipos de una especie y su forma en esa generación, uno o dos y en el orden del juego. Una forma sin tipos propios o
 * desconocida da los de la especie; una especie que no existe, ninguno.
 */
export function speciesTypes(species: number, form = 0, generation: Generation = 4): readonly MoveType[] {
  return speciesData(TABLES, species, form, generation) ?? [];
}
