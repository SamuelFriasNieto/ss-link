// La tabla de salvajes que lleva dentro cada mapa de la ROM (ADR 0060): qué sale con cada método y cuánto. Los grupos, según
// pk3DS; las probabilidades y qué hace la cabecera, del código del juego (`DllField`: en X, `0x719D5C`, `0x71A3C4` y `0x72856C`;
// en Rubí Omega, `0x77E2B4` y `0x770FE8`).
import { MAX_SPECIES_GEN6, type WildGroup, type WildMethod, type WildMon } from '@ss-link/family-pokemon';
import type { MapFile } from '../map-file';
import type { ProgramData } from '../programs';

/** Lo que sale cada hueco, en tanto por ciento. */
const LAND = [10, 10, 10, 10, 10, 10, 10, 10, 10, 5, 4, 1];
const WATER = [50, 30, 15, 4, 1];
const ROD = [60, 35, 5];
const HIDDEN = [60, 35, 5];
const HORDES = [60, 35, 5];
/** Los Pokémon de cada horda, que salen a la vez. */
const HORDE_SIZE = 5;

/** La tabla de un programa: un byte por grupo, a 0 si no lo hay, y detrás, los huecos. */
export interface WildTable {
  size: number;
  slots: number;
  /** El byte de las hordas: cuántas salen por cada cien encuentros. */
  hordeRate: number;
  /** El único grupo donde salen andando, o null si en todos. En los demás hace falta Dulce Aroma. */
  hordesIn: WildMethod | null;
  /** Los bytes que, a cero, apagan lo que sale al andar y con Surf, con sus hordas. Ninguno si el juego no los mira (`program.grace`). */
  rates: readonly number[];
  /** Cada grupo, en el orden en que se enseñan: su byte de la cabecera y su primer hueco. En las cuevas también es `grass`. */
  groups: readonly { method: WildMethod; head: number; from: number; chances: readonly number[] }[];
}

const XY_GROUPS: WildTable['groups'] = [
  { method: 'grass', head: 0, from: 0, chances: LAND },
  { method: 'yellow-flowers', head: 1, from: 12, chances: LAND },
  { method: 'purple-flowers', head: 2, from: 24, chances: LAND },
  { method: 'red-flowers', head: 3, from: 36, chances: LAND },
  { method: 'rough-terrain', head: 4, from: 48, chances: LAND },
  { method: 'horde', head: 10, from: 79, chances: HORDES },
  { method: 'surf', head: 5, from: 60, chances: WATER },
  { method: 'rock-smash', head: 6, from: 65, chances: WATER },
  { method: 'old-rod', head: 7, from: 70, chances: ROD },
  { method: 'good-rod', head: 8, from: 73, chances: ROD },
  { method: 'super-rod', head: 9, from: 76, chances: ROD },
];

/** Con dos clases de hierba, y tres huecos que solo salen buscando con el DexNav. */
const ORAS_GROUPS: WildTable['groups'] = [
  { method: 'grass', head: 0, from: 0, chances: LAND },
  { method: 'tall-grass', head: 1, from: 12, chances: LAND },
  { method: 'horde', head: 8, from: 46, chances: HORDES },
  { method: 'dex-nav', head: 2, from: 24, chances: HIDDEN },
  { method: 'surf', head: 3, from: 27, chances: WATER },
  { method: 'rock-smash', head: 4, from: 32, chances: WATER },
  { method: 'old-rod', head: 5, from: 37, chances: ROD },
  { method: 'good-rod', head: 6, from: 40, chances: ROD },
  { method: 'super-rod', head: 7, from: 43, chances: ROD },
];

export const TABLES: Record<ProgramData['programId'], WildTable> = {
  xy: { size: 0x188, slots: 0x10, hordeRate: 10, hordesIn: null, rates: [0, 1, 2, 3, 4, 5], groups: XY_GROUPS },
  oras: { size: 0x104, slots: 0x0e, hordeRate: 8, hordesIn: 'tall-grass', rates: [], groups: ORAS_GROUPS },
};

/** Un hueco: la especie en 11 bits, con su forma encima, sus niveles y lo que sale. Uno vacío tiene la especie a 0. */
export interface Slot {
  species: number;
  form: number;
  min: number;
  max: number;
  chance: number;
}

/** Los huecos de cada grupo que hay, seguidos: en una horda, los cinco de cada una. `kind`, su byte de la cabecera. */
export function groupSlots({ groups, slots: first }: WildTable, wild: Uint8Array): { method: WildMethod; kind: number; slots: Slot[] }[] {
  const view = new DataView(wild.buffer, wild.byteOffset, wild.byteLength);
  return groups
    .filter(({ head }) => wild[head] !== 0)
    .map(({ method, head, from, chances }) => {
      const each = method === 'horde' ? HORDE_SIZE : 1;
      const slots = Array.from({ length: chances.length * each }, (_, i) => {
        const at = first + (from + i) * 4;
        const species = view.getUint16(at, true);
        return { species: species & 0x7ff, form: species >> 11, min: wild[at + 2], max: wild[at + 3], chance: chances[Math.floor(i / each)] };
      });
      return { method, kind: wild[head], slots };
    });
}

/** Los de la tabla de un mapa, sin lo que llevan; vacío si no tiene. Null si no cuadra. */
export function tableGroups(table: WildTable, { wild }: MapFile): WildGroup[] | null {
  if (wild.length < table.size) return [];

  const groups: WildGroup[] = [];
  const all = groupSlots(table, wild);
  const lured = table.hordesIn !== null && !all.some((g) => g.method === table.hordesIn);
  for (const { method, kind, slots } of all) {
    const horde = method === 'horde';
    const mons = new Map<number, WildMon>();
    for (const [i, { species, min, max, chance }] of slots.entries()) {
      if (!species || species > MAX_SPECIES_GEN6 || !min || min > max || max > 100) return null;
      const seen = mons.get(species) ?? { species, min, max, chance: 0, items: [] };
      mons.set(species, seen);
      seen.min = Math.min(seen.min, min);
      seen.max = Math.max(seen.max, max);
      // En una horda, una especie cuenta una vez aunque salgan cinco.
      const mates = horde ? slots.slice(i - (i % HORDE_SIZE), i) : [];
      if (!mates.some((mate) => mate.species === species)) seen.chance += chance;
    }
    groups.push({
      method,
      ...(horde && (lured ? { variant: 'sweet-scent' as const } : { rate: kind })),
      mons: [...mons.values()].sort((a, b) => b.chance - a.chance),
    });
  }
  return groups;
}
