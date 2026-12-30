// Las tablas de salvajes de la ROM (`a/1/2/6`, ADR 0060): qué sale con cada método y cuánto.
import type { WildGroup, WildMethod, WildMon } from '@ss-link/family-pokemon';
import { isSpecies } from '../species';

/** Una tabla: siete tasas, qué clase de sitio es y, detrás, los huecos de cada método, de 4 bytes. */
export const TABLE = { size: 0xe8, place: 7, slots: 8 };
/** En la memoria, el byte del sitio lleva además si hay una tabla cargada. */
export const LOADED = 0x80;
const SEASONS = 4;

/** Lo que sale cada hueco, en tanto por ciento. */
const WALK = [20, 20, 10, 10, 10, 10, 5, 5, 4, 4, 1, 1];
const SURF = [60, 30, 5, 4, 1];
const ROD = [40, 40, 15, 4, 1];
/** Lo que se mueve al andar es otra cosa según el sitio: la hierba, el polvo de una cueva o la sombra de un puente. */
const MOVING: readonly WildMethod[] = ['shaking-grass', 'dust-cloud', 'bridge-shadow'];
/** En el orden de la tabla. La única caña de estos juegos es la Supercaña. */
export const METHODS: readonly [method: WildMethod | null, chances: readonly number[]][] = [
  ['grass', WALK],
  ['dark-grass', WALK],
  [null, WALK],
  ['surf', SURF],
  ['rippling-surf', SURF],
  ['super-rod', ROD],
  ['rippling-rod', ROD],
];

/** Un hueco: la especie en 11 bits, con su forma encima, y sus niveles. */
export const readSlot = (view: DataView, at: number) => {
  const mon = view.getUint16(at, true);
  return { species: mon & 0x7ff, form: mon >> 11, min: view.getUint8(at + 2), max: view.getUint8(at + 3) };
};

/** Lo que sale con un método. Null si no cuadra. */
function group(method: WildMethod, view: DataView, from: number, chances: readonly number[]): WildGroup | null {
  const mons = new Map<number, WildMon>();
  for (const [i, chance] of chances.entries()) {
    const { species, min, max } = readSlot(view, from + i * 4);
    if (!isSpecies(species) || min < 1 || max > 100 || min > max) return null;
    const seen = mons.get(species);
    if (seen) Object.assign(seen, { min: Math.min(seen.min, min), max: Math.max(seen.max, max), chance: seen.chance + chance });
    else mons.set(species, { species, min, max, chance, items: [] });
  }
  return { method, mons: byChance([...mons.values()]) };
}

export const byChance = (mons: WildMon[]): WildMon[] => mons.sort((a, b) => b.chance - a.chance);

/** Los grupos de un archivo: una lista, o una por estación (primavera, verano, otoño e invierno). Null si no cuadra. */
export function parseTables(file: Uint8Array): WildGroup[][] | null {
  if (file.length !== TABLE.size && file.length !== TABLE.size * SEASONS) return null;
  const tables: WildGroup[][] = [];
  for (let from = 0; from < file.length; from += TABLE.size) {
    const view = new DataView(file.buffer, file.byteOffset + from, TABLE.size);
    const groups: WildGroup[] = [];
    let at = TABLE.slots;
    for (const [i, [known, chances]] of METHODS.entries()) {
      if (view.getUint8(i)) {
        const read = group(known ?? MOVING[view.getUint8(TABLE.place)] ?? MOVING[0], view, at, chances);
        if (!read) return null;
        groups.push(read);
      }
      at += chances.length * 4;
    }
    tables.push(groups);
  }
  return tables;
}
