// Los salvajes que trae la ROM (ADR 0060): las tablas de los mapas y lo que se sale de ellas. Nada de esto cambia al jugar.
import { nationalSpecies3, type WildGroup, type WildItem, type WildMon } from '@ss-link/family-pokemon';
import type { Cartridge } from '../cartridge';
import { cartridge as header } from '../game';
import type { Table } from '../versions';

export interface Tile {
  x: number;
  y: number;
}

/** Un Pokémon de una sala del Frente: su nivel en el reto del 50 y, en el libre, cuánto menos que el mejor del equipo. */
export interface FacilityMon {
  species: number;
  level: number;
}

/** De una lista de huecos: cuánto sale cada número, que casi siempre es la especie. */
type Shares = ReadonlyMap<number, number>;

export interface WildData {
  /** Las tablas de cada mapa. Solo la Cueva Cambiante tiene más de una. */
  maps: ReadonlyMap<number, readonly WildGroup[][]>;
  /** El brote que puede haber en cada mapa. */
  outbreaks: ReadonlyMap<number, WildMon>;
  /** Los mapas por los que pasa el errante. */
  roamerMaps: ReadonlySet<number>;
  /** Las casillas de agua del mapa de Feebas, en el orden en que las cuenta el juego. Null si no son las suyas. */
  river: readonly Tile[] | null;
  /** Por piso, los puestos que salen; y por nivel del reto y ronda, los Pokémon de cada puesto. */
  pyramid: { floors: readonly Shares[]; modes: readonly (readonly FacilityMon[][])[] } | null;
  /** Por racha, las especies; y por nivel del reto y racha, sus niveles. */
  pike: { streaks: readonly Shares[]; modes: readonly (readonly FacilityMon[][])[] } | null;
  itemsOf(species: number): WildItem[];
}

export const byChance = (mons: readonly WildMon[]): WildMon[] => mons.toSorted((a, b) => b.chance - a.chance);
const range = (count: number) => Array.from({ length: count }, (_, i) => i);
const SLOT = 4;

/** Null si no es una tabla de salvajes: con un puntero a otra cosa, los niveles o las especies no cuadran. */
function groupsOf(slots: DataView, methods: (typeof header.wild.lists)[number], itemsOf: WildData['itemsOf']): WildGroup[] | null {
  let next = 0;
  const groups: WildGroup[] = [];
  for (const [method, chances] of methods) {
    const mons = new Map<number, WildMon>();
    for (const chance of chances) {
      const at = next++ * SLOT;
      const [min, max, species] = [slots.getUint8(at), slots.getUint8(at + 1), nationalSpecies3(slots.getUint16(at + 2, true))];
      if (species === null || !min || max > 100) return null;
      const known = mons.get(species);
      // En algunos huecos del juego el menor y el mayor están al revés.
      const [low, high] = [Math.min(min, max), Math.max(min, max)];
      if (known) Object.assign(known, { min: Math.min(known.min, low), max: Math.max(known.max, high), chance: known.chance + chance });
      else mons.set(species, { species, min: low, max: high, chance, items: itemsOf(species) });
    }
    groups.push({ method, mons: byChance([...mons.values()]) });
  }
  return groups;
}

/** Como los reparte el juego: si lo normal y lo raro son lo mismo, lo lleva siempre. */
async function heldItems(rom: Cartridge): Promise<WildData['itemsOf']> {
  const { count, row, items } = header.species;
  const data = await rom.bytes(await rom.table('species'), count * row);
  const held = new Map(
    range(count).map((i) => {
      const [common, rare] = [0, 2].map((at) => data.getUint16(i * row + items + at, true));
      const list =
        common === rare
          ? [{ item: common, chance: 100 }]
          : [
              { item: common, chance: 50 },
              { item: rare, chance: 5 },
            ];
      return [nationalSpecies3(i), list.filter((it) => it.item)];
    }),
  );
  return (species) => held.get(species) ?? [];
}

/** Los huecos de la lista número `list` de una fila, o null si esa fila no la tiene. */
async function slotsAt(rom: Cartridge, row: DataView, list: number): Promise<DataView | null> {
  const info = row.getUint32(4 + list * 4, true);
  const count = header.wild.lists[list].reduce((sum, [, chances]) => sum + chances.length, 0);
  return info ? rom.bytes(await rom.pointer(info + 4), count * SLOT) : null;
}

async function mapTables(rom: Cartridge, itemsOf: WildData['itemsOf']): Promise<WildData['maps']> {
  const { row, lists } = header.wild;
  const table = await rom.table('wild');
  const rows: DataView[] = [];
  /** Más filas que mapas hay: sin el final, no es la tabla. */
  const most = 1024;
  for (let i = 0; ; i++) {
    const next = await rom.bytes(table + i * row, row);
    if (next.getUint8(0) === 0xff) break;
    if (i === most) throw new Error('La tabla de salvajes no acaba');
    rows.push(next);
  }
  if (!rows.length) throw new Error('La tabla de salvajes está vacía');
  const maps = new Map<number, WildGroup[][]>();
  // Todas a la vez: una detrás de otra, cada lectura esperaría a que el motor acabe su fotograma.
  const read = await Promise.all(
    rows.map((r) =>
      Promise.all(
        lists.map(async (methods, list) => {
          const slots = await slotsAt(rom, r, list);
          return slots ? groupsOf(slots, methods, itemsOf) : [];
        }),
      ),
    ),
  );
  read.forEach((groups, i) => {
    const map = rows[i].getUint16(0, false);
    if (groups.some((g) => g === null)) throw new Error(`Los salvajes del mapa ${map} no se entienden`);
    maps.set(map, [...(maps.get(map) ?? []), groups.flatMap((g) => g!)]);
  });
  return maps;
}

async function outbreaks(rom: Cartridge, itemsOf: WildData['itemsOf']): Promise<WildData['outbreaks']> {
  const { count, row, level, map, chance } = header.outbreaks;
  const rows = await rom.bytes(await rom.table('outbreaks'), count * row);
  return new Map(
    range(count).flatMap((i) => {
      const species = nationalSpecies3(rows.getUint16(i * row, true));
      const at = rows.getUint8(i * row + level);
      return species === null ? [] : [[rows.getUint8(i * row + map), { species, min: at, max: at, chance, items: itemsOf(species) }] as const];
    }),
  );
}

async function roamerMaps(rom: Cartridge): Promise<WildData['roamerMaps']> {
  const { row, max } = header.roamer;
  const table = await rom.table('roamerRoutes');
  const maps = new Set<number>();
  for (let i = 0; i < max; i++) {
    const map = (await rom.bytes(table + i * row, 1)).getUint8(0);
    if (map === 0xff) return maps;
    maps.add(map);
  }
  throw new Error('La lista de rutas no acaba');
}

async function river(rom: Cartridge): Promise<WildData['river']> {
  const { layout, feebas } = header;
  const group = await rom.pointer((await rom.table('maps')) + (feebas.map >> 8) * 4);
  const at = await rom.pointer(await rom.pointer(group + (feebas.map & 0xff) * 4));
  const [width, height] = await Promise.all([rom.pointer(at + layout.width), rom.pointer(at + layout.height)]);
  if (width * height > 0x2800) return null; // no cabe en el juego
  const blocks = await rom.bytes(await rom.pointer(at + layout.blocks), width * height * 2);
  const lists = await Promise.all(
    layout.tilesets.map(async (set) => rom.bytes(await rom.pointer((await rom.pointer(at + set)) + layout.behaviors), layout.second * 2)),
  );
  const tiles = range(width * height).flatMap((i) => {
    const id = blocks.getUint16(i * 2, true) & layout.id;
    const behavior = lists[id < layout.second ? 0 : 1].getUint8((id % layout.second) * 2);
    return behavior === feebas.water ? [{ x: i % width, y: Math.floor(i / width) }] : [];
  });
  return tiles.length === feebas.tiles ? tiles : null;
}

/** De las filas de una sala, cuánto sale cada número en la hierba. */
async function shares(rom: Cartridge, table: Table, count: number): Promise<Shares[]> {
  const { row, lists } = header.wild;
  const rows = await rom.bytes(await rom.table(table), count * row);
  const [[, chances]] = lists[0];
  return Promise.all(
    range(count).map(async (i) => {
      const slots = await slotsAt(rom, new DataView(rows.buffer, rows.byteOffset + i * row, row), 0);
      if (!slots) throw new Error('Una sala del Frente sin salvajes');
      const all = new Map<number, number>();
      chances.forEach((chance, n) => {
        const number = slots.getUint16(n * SLOT + 2, true);
        all.set(number, (all.get(number) ?? 0) + chance);
      });
      return all;
    }),
  );
}

/** Los Pokémon de cada una de las listas que hay desde ahí. */
const monLists = (rom: Cartridge, table: number, lists: number, mons: number): Promise<FacilityMon[][]> =>
  Promise.all(
    range(lists).map(async (i) => {
      const size = header.facilities.mon;
      const list = await rom.bytes(await rom.pointer(table + i * 4), mons * size);
      return range(mons).map((n) => ({ species: nationalSpecies3(list.getUint16(n * size, true)) ?? 0, level: list.getUint8(n * size + 2) }));
    }),
  );

async function pyramid(rom: Cartridge): Promise<WildData['pyramid']> {
  const { floors, rounds } = header.facilities.pyramid;
  const all = await shares(rom, 'pyramidWild', floors);
  const mons = Math.max(...all.flatMap((floor) => [...floor.keys()]));
  const modes = await Promise.all((['pyramid50', 'pyramidOpen'] as const).map(async (mode) => monLists(rom, await rom.table(mode), rounds, mons)));
  return { floors: all, modes };
}

async function pike(rom: Cartridge): Promise<WildData['pike']> {
  const { mons, streaks } = header.facilities.pike;
  const count = streaks.length + 1;
  const all = await shares(rom, 'pikeWild', count);
  const table = await rom.table('pikeMons');
  const modes = await Promise.all([0, 1].map(async (mode) => monLists(rom, await rom.pointer(table + mode * 4), count, mons)));
  return { streaks: all.map((s) => new Map([...s].map(([species, chance]) => [nationalSpecies3(species) ?? 0, chance]))), modes };
}

/** Rechaza sin las tablas de los mapas. Sin algo de lo demás, que no está en ellas, se da el resto. */
export async function readWild(rom: Cartridge): Promise<WildData> {
  const itemsOf = await heldItems(rom).catch(() => () => []);
  const or = <T>(value: Promise<T>, none: T) => value.catch(() => none);
  const [maps, swarms, roamer, water, inPyramid, inPike] = await Promise.all([
    mapTables(rom, itemsOf),
    or(outbreaks(rom, itemsOf), new Map()),
    or(roamerMaps(rom), new Set()),
    or(river(rom), null),
    or(pyramid(rom), null),
    or(pike(rom), null),
  ]);
  return { maps, outbreaks: swarms, roamerMaps: roamer, river: water, pyramid: inPyramid, pike: inPike, itemsOf };
}
