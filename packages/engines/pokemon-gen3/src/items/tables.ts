// Los objetos que trae la ROM (ADR 0067): los eventos de cada mapa y lo que dan sus guiones. Nada de esto cambia al jugar.
import type { MapItem } from '@ss-link/family-pokemon';
import type { Cartridge, Peek } from '../cartridge';
import { cartridge as header } from '../game';
import { foundBy, giftsIn } from './scripts';

/** `flags`: se tiene en cuanto esté puesta alguna. `script`: el que da un regalo. */
export type RomItem = Omit<MapItem, 'taken'> & { flags: number[]; script?: number };
/** `berry`: la que tenía al empezar la partida, o null. */
export interface RomTree {
  tree: number;
  x: number;
  y: number;
  berry: number | null;
}

const { events: layout, items: marks, map: mapHeader } = header;
const range = (count: number) => Array.from({ length: count }, (_, i) => i);
/** Más mapas de los que tiene ningún grupo. */
const GROUP_MAX = 256;
/** En más mapas, un guion es de los que tienen todos: lo que da no es de ninguno (el de los Centros Pokémon). */
const SHARED = 2;
/** En la lista de guiones de un mapa: los que esperan a una condición llevan a otra lista. */
const OWN = { row: 5, waits: [2, 4], wait: 8, script: 4, max: 32 } as const;
/** Lo que ocupa cada árbol en el guion que los planta, y su orden. */
const PLANT = { row: 4, op: 0x8a } as const;

const pointer = (peek: Peek, at: number) => peek(at, 4)?.getUint32(0, true) ?? 0;

/** Las filas de una de las listas de eventos. */
function rowsOf(peek: Peek, events: number, { list, row }: { list: number; row: number }): DataView[] {
  const count = peek(events + list, 1)?.getUint8(0) ?? 0;
  const at = count ? pointer(peek, events + layout.lists + list * 4) : 0;
  return range(count).flatMap((i) => peek(at + i * row, row) ?? []);
}

/** Las cabeceras de los mapas de cada grupo. Cuántos hay en uno no está escrito: acaba donde empieza el siguiente. */
function headersOf(peek: Peek, table: number): number[][] {
  const lists = range(mapHeader.groups).map((g) => pointer(peek, table + g * 4));
  return lists.map((list) => {
    const end = Math.min(list + GROUP_MAX * 4, ...[...lists, table].filter((other) => other > list));
    return list ? range((end - list) / 4).map((i) => pointer(peek, list + i * 4)) : [];
  });
}

/** Los guiones del propio mapa: al entrar en él, y los que esperan a que pase algo. */
function ownScripts(peek: Peek, at: number): number[] {
  const scripts: number[] = [];
  for (let i = 0; i < OWN.max; i++) {
    const row = peek(at + i * OWN.row, OWN.row);
    const kind = row?.getUint8(0);
    if (!row || !kind) break;
    const to = row.getUint32(1, true);
    if (!OWN.waits.some((w) => w === kind)) scripts.push(to);
    else for (let n = 0; n < OWN.max && peek(to + n * OWN.wait, 2)?.getUint16(0, true); n++) scripts.push(pointer(peek, to + n * OWN.wait + OWN.script));
  }
  return scripts;
}

/** Lo de todos los mapas que hace falta para uno: las marcas que esconden a alguien, los guiones de todas partes y los árboles. */
export interface World {
  headers: number[][];
  hides: ReadonlySet<number>;
  shared: ReadonlySet<number>;
  newTrees: ReadonlyMap<number, number>;
}

export async function readWorld(rom: Cartridge): Promise<World> {
  const table = await rom.table('maps');
  const plants = await rom.table('newTrees').catch(() => 0);
  return rom.gather((peek) => {
    const headers = headersOf(peek, table);
    const hides = new Set<number>();
    const uses = new Map<number, number>();
    for (const at of headers.flat()) {
      const { script, flag } = layout.people;
      const people = rowsOf(peek, pointer(peek, at + mapHeader.events), layout.people);
      for (const p of people) hides.add(p.getUint16(flag, true));
      for (const s of new Set(people.map((p) => p.getUint32(script, true)))) uses.set(s, (uses.get(s) ?? 0) + 1);
    }
    const newTrees = new Map<number, number>();
    for (let i = 0; i < GROUP_MAX; i++) {
      const row = peek(plants + i * PLANT.row, PLANT.row);
      if (row?.getUint8(0) !== PLANT.op) break;
      newTrees.set(row.getUint8(1), row.getUint8(2));
    }
    return { headers, hides, shared: new Set([...uses].filter(([, maps]) => maps > SHARED).map(([s]) => s)), newTrees };
  });
}

/** El mismo, en dos sitios o por dos caminos del guion, es uno solo, aunque cada camino ponga su marca. */
function merge(items: readonly RomItem[]): RomItem[] {
  const merged: RomItem[] = [];
  for (const item of items) {
    const same = merged.find(
      (o) => o.item === item.item && ((o.script !== undefined && o.script === item.script) || o.flags.some((f) => item.flags.includes(f))),
    );
    if (same) same.flags = [...new Set([...same.flags, ...item.flags])];
    else merged.push({ ...item });
  }
  return merged;
}

/** Null si ese mapa no está. */
export function readMap(rom: Cartridge, world: World, map: number): Promise<{ items: RomItem[]; trees: RomTree[] } | null> {
  return rom.gather((peek) => {
    const at = world.headers[map >> 8]?.[map & 0xff] ?? 0;
    const events = pointer(peek, at + mapHeader.events);
    if (!peek(events, layout.lists)) return null;
    const { people: person, signs: sign, steps: step } = layout;
    const [people, signs, steps] = [person, sign, step].map((list) => rowsOf(peek, events, list));
    const tile = (row: DataView, { x, y }: { x: number; y: number }) => ({ x: row.getInt16(x, true), y: row.getInt16(y, true) });
    const lasts = (flag: number) => flag >= marks.lasting && !world.hides.has(flag);
    const gifts = (script: number, where: { kind: 'ball' | 'gift'; x: number | null; y: number | null }) =>
      world.shared.has(script) ? [] : giftsIn(peek, script, lasts).map(({ flag, ...given }): RomItem => ({ ...where, ...given, flags: [flag] }));

    const isTree = (p: DataView) => p.getUint8(person.movement) === layout.tree;
    const found = people
      .filter((p) => !isTree(p))
      .flatMap((p): RomItem[] => {
        const script = p.getUint32(person.script, true);
        const ball = foundBy(peek, script);
        return ball
          ? [{ kind: 'ball', ...ball, ...tile(p, person), flags: [p.getUint16(person.flag, true)] }]
          : gifts(script, { kind: 'gift', ...tile(p, person) });
      });
    const inSigns = signs.flatMap((s): RomItem[] => {
      const kind = s.getUint8(sign.kind);
      if (kind === sign.hidden)
        return [{ kind: 'hidden', item: s.getUint16(sign.item, true), count: 1, ...tile(s, sign), flags: [marks.hidden + s.getUint16(sign.number, true)] }];
      return kind < sign.scripts ? gifts(s.getUint32(sign.script, true), { kind: 'ball', ...tile(s, sign) }) : [];
    });
    const scenes = [...steps.map((s) => s.getUint32(step.script, true)), ...ownScripts(peek, pointer(peek, at + mapHeader.scripts))];
    const inScenes = scenes.flatMap((script) => gifts(script, { kind: 'gift', x: null, y: null }));
    const trees = people.filter(isTree).map((p): RomTree => {
      const tree = p.getUint16(person.tree, true);
      return { tree, ...tile(p, person), berry: world.newTrees.get(tree) ?? null };
    });
    return { items: merge([...found, ...inSigns, ...inScenes]), trees };
  });
}
