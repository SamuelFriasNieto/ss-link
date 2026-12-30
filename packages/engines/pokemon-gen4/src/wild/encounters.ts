// Los salvajes del mapa actual (WILD_ENCOUNTERS, ADR 0060), de la tabla de encuentros que el juego tiene cargada: la misma
// que usan los salvajes en pareja (ADR 0050). Los nombres son los de github.com/pret/pokeheartgold.
import type { WildGroup, WildHere, WildMethod, WildMon } from '@ss-link/family-pokemon';
import { MAX_SPECIES } from '@ss-link/family-pokemon';
import type { WildSlots } from '../duo-battle/wild';

/** `EncounterData`: la tabla de encuentros del mapa, tal como la carga el juego. */
export const ENCOUNTERS = { levels: 0x08, morning: 0x14, day: 0x2c, night: 0x44, surf: 0x64, size: 0xc4 } as const;
/** `EncounterData`: la tasa de hierba en el byte 0, la de Surf en el 1 y, tras las listas de andar y los sonidos, los grupos de 4 bytes (mín, máx, especie). */
export const TABLE = { landRate: 0x00, surfRate: 0x01, surf: 0x64, rockSmash: 0x78, oldRod: 0x80, goodRod: 0x94, superRod: 0xa8 } as const;

/** Lo que sale cada hueco, en tanto por ciento (`EncounterSlot_WildMonSlotRoll_*`). */
export const LAND_RATES = [20, 20, 10, 10, 10, 10, 5, 5, 4, 4, 1, 1];
export const SURF_RATES = [60, 30, 5, 4, 1];
const ROCK_SMASH_RATES = [80, 20];
const ROD_RATES = [40, 30, 15, 10, 5];
const SLOTS: [WildMethod, number, number[]][] = [
  ['surf', TABLE.surf, SURF_RATES],
  ['rock-smash', TABLE.rockSmash, ROCK_SMASH_RATES],
  ['old-rod', TABLE.oldRod, ROD_RATES],
  ['good-rod', TABLE.goodRod, ROD_RATES],
  ['super-rod', TABLE.superRod, ROD_RATES],
];

export type DayPeriod = 'morning' | 'day' | 'night';
/** La franja de esa hora: mañana de 4 a 9, día de 10 a 19 y noche el resto (`GF_RTC_GetTimeOfDay`). */
export const periodOf = (hour: number): DayPeriod => (hour >= 4 && hour < 10 ? 'morning' : hour >= 10 && hour < 20 ? 'day' : 'night');
const LAND_LIST: Record<DayPeriod, number> = { morning: ENCOUNTERS.morning, day: ENCOUNTERS.day, night: ENCOUNTERS.night };

/** La franja de esa hora y, detrás, las otras: el primer salvaje pudo salir justo antes de cambiar. */
export const aroundNow = (hour: number): DayPeriod[] => [...new Set<DayPeriod>([periodOf(hour), 'morning', 'day', 'night'])];

export type Slot = { species: number; min: number; max: number; chance: number };

/** Junta los huecos de cada especie; null si alguno no cuadra. Los vacíos (especie 0) no cuentan. */
export function group(method: WildMethod, slots: Slot[]): WildGroup | null | undefined {
  const mons = new Map<number, WildMon>();
  for (const s of slots) {
    if (s.species === 0) continue;
    if (s.species > MAX_SPECIES || s.min < 1 || s.max > 100 || s.min > s.max) return null;
    const seen = mons.get(s.species);
    if (seen) Object.assign(seen, { min: Math.min(seen.min, s.min), max: Math.max(seen.max, s.max), chance: seen.chance + s.chance });
    else mons.set(s.species, { species: s.species, min: s.min, max: s.max, chance: s.chance, items: [] });
  }
  return mons.size ? { method, mons: [...mons.values()].sort((a, b) => b.chance - a.chance) } : undefined;
}

const u16 = (table: Uint8Array, at: number): number => table[at] | (table[at + 1] << 8);
const landSlots = (table: Uint8Array, period: DayPeriod): Slot[] =>
  LAND_RATES.map((chance, i) => ({
    species: u16(table, LAND_LIST[period] + i * 2),
    min: table[ENCOUNTERS.levels + i],
    max: table[ENCOUNTERS.levels + i],
    chance,
  }));
const rangeSlots = (table: Uint8Array, at: number, rates: number[]): Slot[] =>
  rates.map((chance, i) => ({ species: u16(table, at + i * 4 + 2), min: table[at + i * 4], max: table[at + i * 4 + 1], chance }));

/** Los huecos de andar y de Surf, para elegir el segundo salvaje en pareja. */
export function johtoSlots(table: Uint8Array, hour: number): WildSlots | null {
  if (table.length < ENCOUNTERS.size) return null;
  return { land: aroundNow(hour).map((period) => landSlots(table, period)), surf: rangeSlots(table, TABLE.surf, SURF_RATES) };
}

/**
 * Los salvajes de una tabla de encuentros cargada a esa hora de la consola, o null si la tabla no cuadra. La franja solo
 * se dice si las listas de andar cambian con ella.
 */
export function readEncounters(table: Uint8Array, hour: number): WildHere | null {
  if (table.length < ENCOUNTERS.size) return null;
  const groups: WildGroup[] = [];
  let period: DayPeriod | null = null;
  if (table[TABLE.landRate]) {
    const [morning, day, night] = [landSlots(table, 'morning'), landSlots(table, 'day'), landSlots(table, 'night')];
    const now = periodOf(hour);
    if (morning.some((s, i) => s.species !== day[i].species || s.species !== night[i].species)) period = now;
    const g = group('grass', landSlots(table, now));
    if (g === null) return null;
    if (g) groups.push(g);
  }
  for (const [method, at, rates] of SLOTS) {
    const g = group(method, rangeSlots(table, at, rates));
    if (g === null) return null;
    if (g) groups.push(g);
  }
  return { period: groups.length ? period : null, groups };
}
