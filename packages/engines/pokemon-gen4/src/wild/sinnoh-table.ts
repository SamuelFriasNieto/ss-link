// La tabla de salvajes de Platino (`WildEncounters` de github.com/pret/pokeplatinum), con otra forma que la de HG/SS:
// una lista de hierba de la que cada cosa cambia unos huecos, y cada grupo de agua con su tasa.
import type { WildGroup, WildHere, WildMethod, WildVariant } from '@ss-link/family-pokemon';
import type { WildSlots } from '../duo-battle/wild';
import { aroundNow, type DayPeriod, group, LAND_RATES, periodOf, type Slot, SURF_RATES } from './encounters';

export const SINNOH = {
  size: 0x1a8,
  landRate: 0x00,
  land: 0x04,
  swarm: 0x64,
  day: 0x6c,
  night: 0x74,
  radar: 0x7c,
  surf: 0xcc,
  oldRod: 0x124,
  goodRod: 0x150,
  superRod: 0x17c,
} as const;
/** Cada hueco: en hierba, nivel y especie; en agua, nivel máximo, mínimo y especie. */
const SLOT = { size: 8, species: 4 };

/** Los huecos de hierba que cambia cada cosa (`WildEncounters_Replace*` y `TryGenerateGrassEncounter_WithRadar`). */
const HOUR_SLOTS = [2, 3];
const SWARM_SLOTS = [0, 1];
export const DAILY_SLOTS = [6, 7];
const RADAR_SLOTS = [4, 5, 10, 11];

/** `GetRodEncounterSlot`: la Caña Vieja, como Surf; las otras dos, iguales. */
const ROD_RATES = [40, 40, 15, 4, 1];
const WATER: [WildMethod, number, number[]][] = [
  ['surf', SINNOH.surf, SURF_RATES],
  ['old-rod', SINNOH.oldRod, SURF_RATES],
  ['good-rod', SINNOH.goodRod, ROD_RATES],
  ['super-rod', SINNOH.superRod, ROD_RATES],
];

/** Lo que pasa hoy en este mapa, según la partida (`special.ts`). */
export interface Special {
  /** El enjambre de hoy es en este mapa. */
  swarm: boolean;
  /** La especie que ocupa cada hueco del día (null: ese no cambia), o null si aquí no los hay. */
  daily: (number | null)[] | null;
}
export const NOTHING_SPECIAL: Special = { swarm: false, daily: null };

const u32 = (table: Uint8Array, at: number): number => new DataView(table.buffer, table.byteOffset, table.byteLength).getUint32(at, true);

/** La lista de hierba, y los huecos que cambia cada cosa. */
function grassOf(table: Uint8Array, special: Special) {
  const base: Slot[] = LAND_RATES.map((chance, i) => {
    const at = SINNOH.land + i * SLOT.size;
    return { species: u32(table, at + SLOT.species), min: table[at], max: table[at], chance };
  });
  /** Los huecos que de verdad cambian de especie, con la nueva. */
  const changed = (slots: number[], species: (number | null)[]) =>
    new Map(
      slots.flatMap((slot, i) => (species[i] === null || species[i] === base[slot].species ? [] : [[slot, { ...base[slot], species: species[i] }] as const])),
    );
  const list = (at: number, slots: number[]) => slots.map((_, i) => u32(table, at + i * 4));

  const day = changed(HOUR_SLOTS, list(SINNOH.day, HOUR_SLOTS));
  const night = changed(HOUR_SLOTS, list(SINNOH.night, HOUR_SLOTS));
  const swarm = changed(SWARM_SLOTS, list(SINNOH.swarm, SWARM_SLOTS));
  const daily = special.daily && changed(DAILY_SLOTS, special.daily);
  const radar = changed(RADAR_SLOTS, list(SINNOH.radar, RADAR_SLOTS));
  /** Lo que sale al andar en esa franja. */
  const at = (period: DayPeriod): Slot[] => {
    const active = [period === 'day' ? day : period === 'night' ? night : null, special.swarm ? swarm : null, daily];
    return base.map((slot, i) => active.find((c) => c?.has(i))?.get(i) ?? slot);
  };
  return { day, night, swarm, daily, radar, at };
}

const waterSlots = (table: Uint8Array, at: number, rates: number[]): Slot[] =>
  rates.map((chance, i) => {
    const slot = at + 4 + i * SLOT.size;
    return { species: u32(table, slot + SLOT.species), min: table[slot + 1], max: table[slot], chance };
  });

/** Los huecos de andar y de Surf, para elegir el segundo salvaje en pareja (con el Pokéradar en marcha no los hay). */
export function sinnohSlots(table: Uint8Array, hour: number, special: Special = NOTHING_SPECIAL): WildSlots | null {
  if (table.length < SINNOH.size) return null;
  return {
    land: u32(table, SINNOH.landRate) ? aroundNow(hour).map(grassOf(table, special).at) : [],
    surf: u32(table, SINNOH.surf) ? waterSlots(table, SINNOH.surf, SURF_RATES) : [],
  };
}

/** Los salvajes de la tabla cargada a esa hora de la consola, o null si no cuadra. */
export function readSinnohEncounters(table: Uint8Array, hour: number, special: Special = NOTHING_SPECIAL): WildHere | null {
  if (table.length < SINNOH.size) return null;
  const groups: WildGroup[] = [];
  let period: WildHere['period'] = null;
  /** Añade el grupo si tiene algo; false si no cuadra. */
  const add = (method: WildMethod, slots: Slot[], extra: Partial<WildGroup> = {}): boolean => {
    const g = group(method, slots);
    if (g) groups.push({ ...g, ...extra });
    return g !== null;
  };

  if (u32(table, SINNOH.landRate)) {
    const { day, night, swarm, daily, radar, at } = grassOf(table, special);
    const now = periodOf(hour);
    if (day.size || night.size) period = now;
    if (!add('grass', at(now))) return null;
    const variant = (name: WildVariant, slots: Map<number, Slot>, isActive?: boolean) =>
      add('grass', [...slots.values()], { variant: name, ...(isActive === undefined ? {} : { active: isActive }) });
    if (!variant('swarm', swarm, special.swarm) || (daily && !variant('daily', daily, true)) || !variant('poke-radar', radar)) return null;
  }
  for (const [method, at, rates] of WATER) {
    if (u32(table, at) && !add(method, waterSlots(table, at, rates))) return null;
  }
  return { period, groups };
}
