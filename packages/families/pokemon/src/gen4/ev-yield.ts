import data from '../../data/ev-yield-gen4.json';
import { MAX_SPECIES, type StatSet } from './pk4';

type Row = [hp: number, atk: number, def: number, spa: number, spd: number, spe: number];
const TABLE = data as unknown as { species: (Row | null)[]; forms: Record<string, Row[]> };

/**
 * Los puntos de esfuerzo que da una especie de Gen 4 (1–493) y su forma al derrotarla, o null si no es de Gen 4. Una
 * forma sin datos propios o desconocida da los de la especie. Datos de `scripts/gen-base-stats.mjs`.
 */
export function evYield(species: number, form = 0): StatSet | null {
  if (!Number.isInteger(species) || species < 1 || species > MAX_SPECIES) return null;
  const row = (form > 0 && TABLE.forms[species]?.[form - 1]) || TABLE.species[species];
  if (!row) return null;
  const [hp, atk, def, spa, spd, spe] = row;
  return { hp, atk, def, spa, spd, spe };
}

/** El orden de la pantalla de datos del juego, con el nombre largo y el corto. */
const STATS: readonly [keyof StatSet, string, string][] = [
  ['hp', 'PS', 'PS'],
  ['atk', 'Ataque', 'At.'],
  ['def', 'Defensa', 'Def.'],
  ['spa', 'At. Esp.', 'At. Esp.'],
  ['spd', 'Def. Esp.', 'Def. Esp.'],
  ['spe', 'Velocidad', 'Vel.'],
];

/** «2 Ataque · 1 Defensa» (o «2 At. · 1 Def.» con `short`): solo lo que da. Sin nada, vacío. */
export function evYieldText(evs: StatSet, length: 'long' | 'short' = 'long'): string {
  return STATS.filter(([stat]) => evs[stat] > 0)
    .map(([stat, long, short]) => `${evs[stat]} ${length === 'short' ? short : long}`)
    .join(' · ');
}
