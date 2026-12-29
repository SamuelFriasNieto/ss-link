import type { Locale } from '@ss-link/core';
import gen4 from '../data/ev-yield-gen4.json';
import gen6 from '../data/ev-yield-gen6.json';
import gen5 from '../data/ev-yield-gen5.json';
import type { Generation } from './generation';
import { STAT_ORDER, type StatSet } from './mon';
import { speciesData, type SpeciesTable } from './species-data';
import { texts } from './texts';

type Row = [hp: number, atk: number, def: number, spa: number, spd: number, spe: number];
const TABLES = { 4: gen4, 5: gen5, 6: gen6 } as unknown as Record<Generation, SpeciesTable<Row>>;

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

/** Solo lo que da: «2 PE de Ataque y 1 de Defensa». Sin nada, vacío. */
export function evYieldSentence(evs: StatSet, locale: Locale): string {
  const t = texts[locale];
  return t.evs(STAT_ORDER.filter((stat) => evs[stat] > 0).map((stat) => ({ points: evs[stat], stat: t.stats[stat] })));
}
