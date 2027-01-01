import { type RomReader, romBytes } from '@ss-link/core';
import { encodeMessages6 } from '@ss-link/family-pokemon/testing';
import { cartridge, garcFile, lz11File, paletteImage } from '@ss-link/system-3ds/testing';

const EMPTY = new Uint8Array(0);

/** Un paquete de `count` archivos, vacíos salvo esos. */
export const archive = (count: number, files: Record<number, Uint8Array>) => garcFile(Array.from({ length: count }, (_, i) => files[i] ?? EMPTY));

/** Una lista con todos sus huecos, y esos nombres en su sitio. */
export const list = (count: number, names: Record<number, string>) => encodeMessages6(Array.from({ length: count }, (_, i) => names[i] ?? '???'));

/** Los textos de un idioma. */
export const messages = (move: string, place: string) =>
  archive(151, {
    13: list(618, { 1: move }),
    34: list(189, { 1: `${move} (habilidad)` }),
    72: list(170, { 0: '', 12: place }),
    96: list(718, { 1: `${move} (objeto)` }),
  });

/** Los datos de todos los mapas, en el archivo `last`: su sitio va en 9 bits, con otra cosa en los demás. */
export function maps(places: Record<number, number>, count = 360, files: Record<number, Uint8Array> = {}, last = 360): Uint8Array {
  const table = new Uint8Array(count * 56);
  const view = new DataView(table.buffer);
  for (let map = 0; map < count; map++) view.setUint16(map * 56 + 0x1c, 0x400 | (places[map] ?? 0), true);
  return archive(last + 1, { ...files, [last]: table });
}

/** Un hueco de la tabla de salvajes: la especie, con su forma, y sus niveles. */
type Slot = readonly [species: number, min: number, max?: number, form?: number];
/** Dónde empieza cada grupo de la tabla, en huecos, y el byte de la cabecera que dice si lo hay. */
const GROUPS = {
  grass: [0, 0],
  yellow: [12, 1],
  purple: [24, 2],
  red: [36, 3],
  rough: [48, 4],
  surf: [60, 5],
  rock: [65, 6],
  oldRod: [70, 7],
  goodRod: [73, 8],
  superRod: [76, 9],
  horde: [79, 10],
} as const;
/** Lo mismo en Rubí Omega, que lleva otros. */
const ORAS_GROUPS = {
  grass: [0, 0],
  tallGrass: [12, 1],
  dexNav: [24, 2],
  surf: [27, 3],
  rock: [32, 4],
  oldRod: [37, 5],
  goodRod: [40, 6],
  superRod: [43, 7],
  horde: [46, 8],
} as const;
type Groups<G> = Partial<Record<keyof G, { kind: number; slots: readonly Slot[] }>>;
const TABLES = { xy: { size: 0x188, slots: 0x10 }, oras: { size: 0x104, slots: 0x0e } };

/** Un personaje del mapa: su modelo, cómo se mueve, su dato (de una emboscada, el número de su lista), la marca que lo esconde y su guion. */
export type Character = {
  id?: number;
  range?: number;
  model: number;
  movement?: number;
  param?: number;
  flag?: number;
  script?: number;
  x?: number;
  y?: number;
};
export type Sign = { script: number; x: number; y: number };

/** El archivo de un mapa, comprimido: lleva algo en el apartado de los salvajes y en el de los personajes. Sin grupos, no tiene tabla. */
export function mapFile(
  groups: Groups<typeof GROUPS> | Groups<typeof ORAS_GROUPS> = {},
  characters: readonly Character[] = [],
  { signs = [], script = EMPTY, oras = false }: { signs?: readonly Sign[]; script?: Uint8Array; oras?: boolean } = {},
): Uint8Array {
  const has = Object.keys(groups).length > 0;
  const table = TABLES[oras ? 'oras' : 'xy'];
  const places: Record<string, readonly [from: number, head: number]> = oras ? ORAS_GROUPS : GROUPS;
  /** Delante de los personajes van los carteles, que miden otra cosa: siempre hay uno, sin nada. */
  const board = [{ script: 0, x: 0, y: 0 }, ...signs];
  const people = 12 + board.length * 0x14;
  const [events, eventsSize] = [0x20, people + characters.length * 0x30];
  const scripts = events + eventsSize;
  const [at, size] = [scripts + script.length, has ? table.size : 0];
  const file = new Uint8Array(at + size + 4);
  const view = new DataView(file.buffer);
  view.setUint32(0, 0x00044f5a, true);
  [0x18, events, scripts, at, at + size].forEach((offset, i) => view.setUint32(4 + i * 4, offset, true));
  view.setUint32(events, eventsSize - 4, true);
  file.set([board.length, characters.length], events + 4);
  file.set(script, scripts);
  board.forEach((sign, i) => [sign.script, 0, 0, 0, sign.x, sign.y].forEach((v, j) => view.setUint16(events + 12 + i * 0x14 + j * 2, v, true)));
  characters.forEach(({ id = 0, range = 0, model, movement = 0, param = 0, flag = 0, script = 0, x = 0, y = 0 }, i) => {
    const character = events + people + i * 0x30;
    for (const [field, value] of [
      [0x00, id],
      [0x10, range],
      [0x08, flag],
      [0x0a, script],
      [0x28, x],
      [0x2a, y],
    ])
      view.setUint16(character + field, value, true);
    view.setUint16(character + 0x02, model, true);
    view.setUint16(character + 0x06, movement, true);
    view.setUint16(character + 0x12, param, true);
  });
  for (const [name, { kind, slots }] of Object.entries(groups)) {
    const [from, head] = places[name];
    file[at + head] = kind;
    slots.forEach(([species, min, max = min, form = 0], i) => {
      const slot = at + table.slots + (from + i) * 4;
      view.setUint16(slot, species | (form << 11), true);
      file.set([min, max], slot + 2);
    });
  }
  return lz11File(file);
}

/** `DllField`, con las listas de las emboscadas en su sitio: las que no se dan están vacías. */
export function fieldModule(lists: Record<number, readonly (readonly [species: number, level: number, chance: number])[]>): Uint8Array {
  const [at, size, count] = [0xf40d0, 60, 62];
  const file = new Uint8Array(at + size * count);
  const view = new DataView(file.buffer);
  for (const [n, slots] of Object.entries(lists))
    slots.forEach(([species, level, chance], i) => {
      view.setUint32(at + Number(n) * size + i * 8, species, true);
      file.set([level, chance], at + Number(n) * size + i * 8 + 4);
    });
  return file;
}

/** Un icono de 40×30 lleno de un color, que lleva en el rojo su número: así se sabe cuál se ha dibujado. */
export const icon = (n: number) => lz11File(paletteImage(40, 30, [((n >> 5) << 11) | ((n & 31) << 6) | 1], () => 0));

export const ROM_FILES = {
  'a/0/7/4': messages('Pound', 'Route 2'),
  'a/0/7/8': messages('Destructor', 'Ruta 2'),
  'a/0/1/2': maps({ 259: 12, 3: 0, 4: 400 }),
};

/** Una ROM de mentira con esos archivos, cuántos trozos se han leído, y un fallo de lectura que se puede poner y quitar. */
export function fakeRom(files: Record<string, Uint8Array> = ROM_FILES) {
  const rom = romBytes(cartridge({ files }));
  const state = { reads: 0, broken: false };
  const reader: RomReader = { read: async (o, n) => (state.reads++, state.broken ? Promise.reject(new Error('disco')) : rom.read(o, n)) };
  return Object.assign(state, { reader });
}
