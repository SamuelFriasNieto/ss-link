import data from '../../data/base-stats-gen4.json';
import { MAX_SPECIES, type StatSet } from './pk4';

type Row = [hp: number, atk: number, def: number, spa: number, spd: number, spe: number];
const TABLE = data as unknown as { species: (Row | null)[]; forms: Record<string, Row[]> };

const toStatSet = ([hp, atk, def, spa, spd, spe]: Row): StatSet => ({ hp, atk, def, spa, spd, spe });

/**
 * Stats base de Gen 4 de una especie (1–493) y su forma, o null si la especie no es de Gen 4. Una forma sin stats
 * propias (Arceus, Unown…) o desconocida da las de la especie.
 */
export function baseStats(species: number, form = 0): StatSet | null {
  if (!Number.isInteger(species) || species < 1 || species > MAX_SPECIES) return null;
  const row = (form > 0 && TABLE.forms[species]?.[form - 1]) || TABLE.species[species];
  return row ? toStatSet(row) : null;
}

/** La suma de las seis stats. */
export const baseStatsTotal = (s: StatSet): number => s.hp + s.atk + s.def + s.spa + s.spd + s.spe;
