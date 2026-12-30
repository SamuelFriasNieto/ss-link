// Un cartucho de Esmeralda de mentira, con las tablas que lee el motor en sitios cualesquiera: nada sale de una ROM.
import { type RomReader, romBytes } from '@ss-link/core';
import { encodeText3 } from '@ss-link/family-pokemon';
import { type GameVersion, loadVersions, type Table } from '../versions';

const BASE = 0x0800_0000;
const SIZE = 0x30_0000;
/** Donde la cabecera de los datos lleva cada puntero. */
const HEADER = { icons: 0x138, iconPalettes: 0x13c, palettes: 0x140, moves: 0x148, abilities: 0x1c0, species: 0x1bc, items: 0x1c8, moveData: 0x1cc } as const;

type Slot = readonly [min: number, max: number, species: number];
/** Los salvajes de un mapa. Los números de las especies son los del juego. */
export interface FakeWild {
  map: number;
  land?: readonly Slot[];
  water?: readonly Slot[];
  rocks?: readonly Slot[];
  rods?: readonly Slot[];
}

/** Lo que hay en un mapa. `script`: dónde está el suyo (`FakeCartridge.script`). */
export interface FakeEvents {
  people?: readonly { x: number; y: number; script?: number; flag?: number; tree?: number }[];
  signs?: readonly { x: number; y: number; script?: number; hidden?: readonly [item: number, id: number] }[];
  /** Los de pisar una casilla. */
  steps?: readonly { x: number; y: number; script: number }[];
  /** Los del mapa: al entrar (3) y, con una condición, en cada fotograma (2). */
  onEnter?: number;
  onFrame?: readonly number[];
}

/** Los mapas que caben en cada grupo. */
const GROUP = 64;

export class FakeCartridge {
  readonly bytes = new Uint8Array(SIZE);
  private readonly view = new DataView(this.bytes.buffer);
  private readonly at = new Map<string, number>();
  /** Lo que se va añadiendo, detrás de lo demás. */
  private free = 0x1d_0000;
  reads = 0;
  readonly rom: RomReader = {
    read: async (offset, length) => {
      this.reads++;
      return romBytes(this.bytes).read(offset, length);
    },
  };

  constructor(readonly version: GameVersion = loadVersions()[0]) {}

  /** Deja sitio y devuelve dónde. */
  private room(size: number): number {
    const at = this.free;
    this.free += (size + 3) & ~3;
    return at;
  }

  /** Donde está esa tabla. La primera vez, le hace sitio y escribe quién lleva a ella. */
  table(name: keyof typeof HEADER | Table, size: number): number {
    const known = this.at.get(name);
    if (known !== undefined) return known;
    const at = this.room(size);
    this.at.set(name, at);
    this.pointer(name in HEADER ? HEADER[name as keyof typeof HEADER] : this.version.namedAt[name as Table], at);
    return at;
  }

  pointer(at: number, to: number): void {
    this.view.setUint32(at, BASE + to, true);
  }

  /** Un texto suelto, y dónde ha quedado. `|` es el cambio de línea del juego. */
  text(text: string): number {
    const bytes = text.split('|').flatMap((line, i) => [...(i ? [0xfe] : []), ...encodeText3(line).slice(0, -1)]);
    const at = this.room(bytes.length + 1);
    this.bytes.set([...bytes, 0xff], at);
    return at;
  }

  private names(table: 'moves' | 'abilities' | 'items', count: number, width: number, names: Record<number, string>): this {
    const at = this.table(table, count * width);
    for (let i = 0; i < count; i++) this.bytes.set(encodeText3(names[i] ?? '-'), at + i * width);
    return this;
  }
  moves = (names: Record<number, string>) => this.names('moves', 355, 13, names);
  abilities = (names: Record<number, string>) => this.names('abilities', 78, 13, names);
  items = (names: Record<number, string>) => this.names('items', 377, 44, names);

  /** Cómo se llaman los entrenadores: cada uno en su fila, tras cuatro bytes de otras cosas. */
  trainers(names: Record<number, string>): this {
    const at = this.table('trainers', 855 * 0x28);
    for (let i = 0; i < 855; i++) this.bytes.set(encodeText3(names[i] ?? ''), at + i * 0x28 + 4);
    return this;
  }

  /** La cabecera de un mapa. Como en el juego, las listas de los grupos van seguidas y, detrás, la que lleva a ellas. */
  private header(group: number, map: number): number {
    if (!this.at.has('maps')) {
      const lists = this.room(34 * GROUP * 4);
      const groups = this.table('maps', 34 * 4);
      for (let g = 0; g < 34; g++) this.pointer(groups + g * 4, lists + g * GROUP * 4);
    }
    const entry = this.follow(this.table('maps', 0) + group * 4) + map * 4;
    if (!this.view.getUint32(entry, true)) this.pointer(entry, this.room(0x1c));
    return this.follow(entry);
  }

  /** Un guion, y dónde ha quedado: órdenes en bytes, y los punteros a otros guiones con `to`. */
  script(...parts: readonly (number | { to: number })[]): number {
    const bytes = parts.flatMap((part) => (typeof part === 'number' ? [part] : [...new Uint8Array(Uint32Array.of(BASE + part.to).buffer)]));
    const at = this.room(bytes.length);
    this.bytes.set(bytes, at);
    return at;
  }

  events(group: number, map: number, { people = [], signs = [], steps = [], onEnter, onFrame }: FakeEvents): this {
    const header = this.header(group, map);
    const events = this.room(20);
    const lists = [people.length * 24, 0, steps.length * 16, signs.length * 12].map((size) => this.room(size));
    this.pointer(header + 4, events);
    this.bytes.set([people.length, 0, steps.length, signs.length], events);
    lists.forEach((list, i) => this.pointer(events + 4 + i * 4, list));
    people.forEach(({ x, y, script, flag = 0, tree }, i) => {
      const at = lists[0] + i * 24;
      this.bytes[at] = i + 1;
      this.halves(at + 4, [x, y]);
      this.bytes[at + 9] = tree === undefined ? 0 : 12;
      this.halves(at + 14, [tree ?? 0]);
      if (script !== undefined) this.pointer(at + 16, script);
      this.halves(at + 20, [flag]);
    });
    steps.forEach(({ x, y, script }, i) => {
      this.halves(lists[2] + i * 16, [x, y]);
      this.pointer(lists[2] + i * 16 + 12, script);
    });
    signs.forEach(({ x, y, script, hidden }, i) => {
      const at = lists[3] + i * 12;
      this.halves(at, [x, y]);
      this.bytes[at + 5] = hidden ? 7 : 0;
      if (hidden) this.halves(at + 8, hidden);
      else this.pointer(at + 8, script!);
    });
    if (onEnter !== undefined || onFrame) {
      const table = onFrame && this.room(onFrame.length * 8 + 2);
      if (table !== undefined)
        onFrame!.forEach((script, i) => {
          this.halves(table + i * 8, [0x4050, 1]);
          this.pointer(table + i * 8 + 4, script);
        });
      const own = this.script(...(onEnter === undefined ? [] : [3, { to: onEnter }]), ...(table === undefined ? [] : [2, { to: table }]), 0);
      this.pointer(header + 8, own);
    }
    return this;
  }

  /** El guion que planta los árboles al empezar: la baya de cada uno. */
  newTrees(berries: Readonly<Record<number, number>>): this {
    this.pointer(this.version.namedAt.newTrees, this.script(...Object.entries(berries).flatMap(([tree, berry]) => [0x8a, Number(tree), berry, 5]), 3));
    return this;
  }

  /** El sitio de un mapa y cómo se llama. */
  map(group: number, map: number, section: number, name: string): this {
    const header = this.header(group, map);
    this.bytes[header + 0x14] = section;
    if (section < 213) this.pointer(this.table('places', 213 * 8) + section * 8 + 4, this.text(name));
    return this;
  }

  /** Efecto, potencia, tipo, precisión y PP, y lo que cuenta de él. */
  move(id: number, [power, type, accuracy, pp]: readonly number[], description: string): this {
    this.bytes.set([0, power, type, accuracy, pp], this.table('moveData', 355 * 12) + id * 12);
    this.pointer(this.table('moveInfo', 354 * 4) + (id - 1) * 4, this.text(description));
    return this;
  }

  /** `internal`: el número que le da el juego a la especie. */
  learnset(internal: number, moves: readonly (readonly [level: number, id: number])[]): this {
    const at = this.room(moves.length * 2 + 2);
    [...moves.map(([level, id]) => (level << 9) | id), 0xffff].forEach((word, i) => this.view.setUint16(at + i * 2, word, true));
    this.pointer(this.table('learnsets', 412 * 4) + internal * 4, at);
    return this;
  }

  /** Un icono con sus dos fotogramas, cada uno de un color de la paleta; con `twice`, detrás van otros dos, del color siguiente. */
  icon(index: number, palette: number, color: number, twice = false): this {
    const at = this.room(0x800);
    this.bytes.fill(color * 0x11, at, at + 0x200);
    if (twice) this.bytes.fill((color + 1) * 0x11, at + 0x400, at + 0x600);
    this.pointer(this.table('icons', 440 * 4) + index * 4, at);
    this.bytes[this.table('iconPalettes', 440) + index] = palette;
    return this;
  }

  /** Lo que lleva una especie salvaje. `internal`: el número que le da el juego. */
  held(internal: number, common: number, rare: number): this {
    const at = this.table('species', 412 * 28) + internal * 28;
    this.halves(at + 0x0c, [common, rare]);
    return this;
  }

  halves(at: number, values: readonly number[]): void {
    values.forEach((v, i) => this.view.setUint16(at + i * 2, v, true));
  }

  /** Una lista de huecos (nivel menor, mayor y especie del juego) y lo que lleva a ella; con menos de los que toca, se repite el último. */
  private slots(count: number, list: readonly Slot[]): number {
    const at = this.room(count * 4);
    for (let i = 0; i < count; i++) {
      const [min, max, species] = list[Math.min(i, list.length - 1)];
      this.bytes.set([min, max], at + i * 4);
      this.halves(at + i * 4 + 2, [species]);
    }
    const info = this.room(8);
    this.bytes[info] = 20;
    this.pointer(info + 4, at);
    return info;
  }

  /** Los salvajes de los mapas, en su orden. Una lista que falte es que ahí no salen. */
  wild(rows: readonly FakeWild[], table: 'wild' | 'pyramidWild' | 'pikeWild' = 'wild'): this {
    const at = this.table(table, (rows.length + 1) * 20);
    rows.forEach(({ map, land, water, rocks, rods }, i) => {
      const row = at + i * 20;
      this.bytes.set([map >> 8, map & 0xff], row);
      [land && this.slots(12, land), water && this.slots(5, water), rocks && this.slots(5, rocks), rods && this.slots(10, rods)].forEach(
        (info, n) => info && this.pointer(row + 4 + n * 4, info),
      );
    });
    this.bytes.set([0xff, 0xff], at + rows.length * 20);
    return this;
  }

  outbreaks(rows: readonly { species: number; level: number; map: number }[]): this {
    const at = this.table('outbreaks', rows.length * 12);
    rows.forEach(({ species, level, map }, i) => {
      this.halves(at + i * 12, [species]);
      this.bytes.set([level, map], at + i * 12 + 10);
    });
    return this;
  }

  roamerRoutes(sets: readonly (readonly number[])[]): this {
    const at = this.table('roamerRoutes', (sets.length + 1) * 6);
    this.bytes.fill(0xff, at, at + (sets.length + 1) * 6);
    sets.forEach((set, i) => this.bytes.set(set, at + i * 6));
    return this;
  }

  /** Las listas de la Pirámide o del Pike, con doce bytes por Pokémon (especie del juego y nivel). Devuelve dónde está la lista de listas. */
  lists(lists: readonly (readonly (readonly [species: number, level: number])[])[], at = this.room(lists.length * 4)): number {
    const size = 12;
    lists.forEach((mons, i) => {
      const list = this.room(mons.length * size);
      mons.forEach(([species, level], n) => {
        this.halves(list + n * size, [species]);
        this.bytes[list + n * size + 2] = level;
      });
      this.pointer(at + i * 4, list);
    });
    return at;
  }

  /** El dibujo de un mapa ya puesto con `map`: lo que hace cada casilla. */
  ground(group: number, map: number, width: number, behaviors: readonly number[]): this {
    const header = this.follow(this.follow(this.table('maps', 0) + group * 4) + map * 4);
    const [layout, blocks, first, second, one, two] = [24, behaviors.length * 2, 24, 24, 512 * 2, 512 * 2].map((size) => this.room(size));
    this.pointer(header, layout);
    this.view.setUint32(layout, width, true);
    this.view.setUint32(layout + 4, behaviors.length / width, true);
    [blocks, first, second].forEach((to, i) => this.pointer(layout + 12 + i * 4, to));
    this.pointer(first + 16, one);
    this.pointer(second + 16, two);
    // El dibujo de cada casilla es el número de lo que hace, y los pares, de la segunda lista.
    behaviors.forEach((b, i) => {
      this.halves(blocks + i * 2, [(b % 2 ? b : 512 + b) | 0x3000]);
      this.halves((b % 2 ? one : two) + b * 2, [b | 0x1000]);
    });
    return this;
  }

  private follow(at: number): number {
    return this.view.getUint32(at, true) - BASE;
  }

  /** Los colores de una paleta, de 15 bits. */
  palette(index: number, colors: Record<number, number>): this {
    const at = this.room(32);
    for (const [i, color] of Object.entries(colors)) this.view.setUint16(at + Number(i) * 2, color, true);
    this.pointer(this.table('palettes', 3 * 8) + index * 8, at);
    return this;
  }
}
