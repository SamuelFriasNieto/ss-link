// La tabla de salvajes de Platino (`WildEncounters` de github.com/pret/pokeplatinum), con otra forma que la de HG/SS:
// una lista de hierba de la que cada cosa cambia unos huecos, y cada grupo de agua con su tasa.
import type { WildGroup, WildHere, WildMethod, WildVariant } from '@ss-link/family-pokemon';
import { group, LAND_RATES, periodOf, type Slot, SURF_RATES } from './encounters';

export const SINNOH = {
  size: 0x1a8, landRate: 0x00, land: 0x04, swarm: 0x64, day: 0x6c, night: 0x74, radar: 0x7c, surf: 0xcc, oldRod: 0x124, goodRod: 0x150, superRod: 0x17c,
} as const;
/** Cada hueco: en hierba, nivel y especie; en agua, nivel máximo, mínimo y especie. */
const SLOT = { size: 8, species: 4 };

/** Los huecos de hierba que cambia cada cosa (`WildEncounters_Replace*` y `TryGenerateGrassEncounter_WithRadar`). */
const HOUR_SLOTS = [2, 3];
const SWARM_SLOTS = [0, 1];
const DAILY_SLOTS = [6, 7];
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

/** Los salvajes de la tabla cargada a esa hora de la consola, o null si no cuadra. */
export function readSinnohEncounters(table: Uint8Array, hour: number, special: Special = NOTHING_SPECIAL): WildHere | null {
  if (table.length < SINNOH.size) return null;
  const dv = new DataView(table.buffer, table.byteOffset, table.byteLength);
  const u32 = (at: number) => dv.getUint32(at, true);
  const groups: WildGroup[] = [];
  let period: WildHere['period'] = null;
  /** Añade el grupo si tiene algo; false si no cuadra. */
  const add = (method: WildMethod, slots: Slot[], extra: Partial<WildGroup> = {}): boolean => {
    const g = group(method, slots);
    if (g) groups.push({ ...g, ...extra });
    return g !== null;
  };

  if (u32(SINNOH.landRate)) {
    const base: Slot[] = LAND_RATES.map((chance, i) => {
      const at = SINNOH.land + i * SLOT.size;
      return { species: u32(at + SLOT.species), min: table[at], max: table[at], chance };
    });
    /** Los huecos que de verdad cambian de especie, con la nueva. */
    const changed = (slots: number[], species: (number | null)[]) =>
      new Map(slots.flatMap((slot, i) => (species[i] === null || species[i] === base[slot].species ? [] : [[slot, { ...base[slot], species: species[i] }] as const])));
    const list = (at: number, slots: number[]) => slots.map((_, i) => u32(at + i * 4));

    const now = periodOf(hour);
    const day = changed(HOUR_SLOTS, list(SINNOH.day, HOUR_SLOTS));
    const night = changed(HOUR_SLOTS, list(SINNOH.night, HOUR_SLOTS));
    if (day.size || night.size) period = now;
    const swarm = changed(SWARM_SLOTS, list(SINNOH.swarm, SWARM_SLOTS));
    const daily = special.daily && changed(DAILY_SLOTS, special.daily);
    const radar = changed(RADAR_SLOTS, list(SINNOH.radar, RADAR_SLOTS));

    const active = [now === 'day' ? day : now === 'night' ? night : null, special.swarm ? swarm : null, daily];
    if (!add('grass', base.map((slot, i) => active.find((c) => c?.has(i))?.get(i) ?? slot))) return null;
    const variant = (name: WildVariant, slots: Map<number, Slot>, isActive?: boolean) =>
      add('grass', [...slots.values()], { variant: name, ...(isActive === undefined ? {} : { active: isActive }) });
    if (!variant('swarm', swarm, special.swarm) || (daily && !variant('daily', daily, true)) || !variant('poke-radar', radar)) return null;
  }
  for (const [method, at, rates] of WATER) {
    if (!u32(at)) continue;
    const slots = rates.map((chance, i) => {
      const slot = at + 4 + i * SLOT.size;
      return { species: u32(slot + SLOT.species), min: table[slot + 1], max: table[slot], chance };
    });
    if (!add(method, slots)) return null;
  }
  return { period, groups };
}
