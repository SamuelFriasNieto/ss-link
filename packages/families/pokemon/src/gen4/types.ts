import data from '../../data/types-gen4.json';
import type { MoveType } from '../capabilities';

const TABLE = data as unknown as { species: (MoveType[] | null)[]; forms: Record<string, MoveType[][]> };

/**
 * Los tipos de Gen 4 de una especie (1–493) y su forma, uno o dos y en el orden del juego. Una forma sin tipos propios o
 * desconocida da los de la especie; una especie que no es de Gen 4, ninguno.
 */
export function speciesTypes(species: number, form = 0): readonly MoveType[] {
  return (form > 0 && TABLE.forms[species]?.[form - 1]) || TABLE.species[species] || [];
}
