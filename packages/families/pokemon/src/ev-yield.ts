import gen4 from '../data/ev-yield-gen4.json';
import gen5 from '../data/ev-yield-gen5.json';
import type { Generation } from './generation';
import type { StatSet } from './mon';
import { speciesData, type SpeciesTable } from './species-data';

type Row = [hp: number, atk: number, def: number, spa: number, spd: number, spe: number];
const TABLES = { 4: gen4, 5: gen5 } as unknown as Record<Generation, SpeciesTable<Row>>;

/**
 * Los puntos de esfuerzo que da una especie y su forma al derrotarla en esa generación, o null si no existe. Una
 * forma sin datos propios o desconocida da los de la especie. Datos de `scripts/gen-base-stats.mjs`.
 */
export function evYield(species: number, form = 0, generation: Generation = 4): StatSet | null {
  const row = speciesData(TABLES, species, form, generation);
  if (!row) return null;
  const [hp, atk, def, spa, spd, spe] = row;
  return { hp, atk, def, spa, spd, spe };
}

/** El orden de la pantalla de datos del juego. */
const STATS: readonly [keyof StatSet, string][] = [
  ['hp', 'PS'],
  ['atk', 'Ataque'],
  ['def', 'Defensa'],
  ['spa', 'At. Esp.'],
  ['spd', 'Def. Esp.'],
  ['spe', 'Velocidad'],
];
const given = (evs: StatSet) => STATS.filter(([stat]) => evs[stat] > 0);

/** Solo lo que da: «2 PE de Ataque y 1 de Defensa». Sin nada, vacío. */
export const evYieldSentence = (evs: StatSet): string =>
  given(evs)
    .map(([stat, name], i) => `${evs[stat]} ${i === 0 ? 'PE ' : ''}de ${name}`)
    .join(' y ');
