import gen4 from '../data/base-stats-gen4.json';
import gen6 from '../data/base-stats-gen6.json';
import gen5 from '../data/base-stats-gen5.json';
import type { Generation } from './generation';
import type { StatSet } from './mon';
import { speciesData, type SpeciesTable } from './species-data';

type Row = [hp: number, atk: number, def: number, spa: number, spd: number, spe: number];
const TABLES = { 4: gen4, 5: gen5, 6: gen6 } as unknown as Record<Generation, SpeciesTable<Row>>;

/**
 * Stats base de una especie y su forma en esa generación, o null si no existe. Una forma sin stats propias (Arceus,
 * Unown…) o desconocida da las de la especie.
 */
export function baseStats(species: number, form = 0, generation: Generation = 4): StatSet | null {
  const row = speciesData(TABLES, species, form, generation);
  if (!row) return null;
  const [hp, atk, def, spa, spd, spe] = row;
  return { hp, atk, def, spa, spd, spe };
}

/** La suma de las seis stats. */
export const baseStatsTotal = (s: StatSet): number => s.hp + s.atk + s.def + s.spa + s.spd + s.spe;
