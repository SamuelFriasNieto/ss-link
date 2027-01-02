// Qué cambia en la partida guardada al dar un jefe, comparada con la misma guardada sin dar nada: para comprobar que solo se
// escribe lo que se debe. Los sitios de la partida van escritos aparte de los del motor, para no repetir sus errores.
import type { Boss } from '@ss-link/family-pokemon';

export interface SaveChange {
  what: string;
  /** Lo da el jefe, o es lo que cambia siempre al guardar. */
  expected: boolean;
}

/** En el primer bloque. */
export const LAYOUT = { flags: 0x1270, flagCount: 0x960, vars: 0x139c, firstVar: 0x4000, varCount: 0x100, trainer: 0x500, badge: 0x867 };
export const POCKETS = {
  objetos: [0x560, 30],
  'objetos clave': [0x5d8, 30],
  'Poké Ball': [0x650, 16],
  'MT y MO': [0x690, 64],
  bayas: [0x790, 46],
} as const;
/** En el segundo: el tiempo jugado (horas, minutos, segundos y sesentavos) y la clave de las cantidades. */
const [PLAY_TIME, KEY] = [0x0e, 0xac];
const SECTOR = 0x1000;
const [COPY, DATA] = [14, 0xf80];
const [ID, COUNT] = [0xff4, 0xffc];

const viewOf = (bytes: Uint8Array) => new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

/** Los trozos de la copia que se guardó la última, por su número: los datos, sin el pie. Y en qué copia está. */
export function latest(sram: Uint8Array): { copy: number; parts: Uint8Array[] } {
  const dv = viewOf(sram);
  const times = [0, 1].map((copy) => dv.getUint32(copy * COPY * SECTOR + COUNT, true));
  const used = times.map((n) => n !== 0xffff_ffff);
  const copy = used[0] && (!used[1] || times[0] > times[1]) ? 0 : 1;
  const parts: Uint8Array[] = [];
  for (let i = 0; i < COPY; i++) {
    const at = (copy * COPY + i) * SECTOR;
    parts[dv.getUint16(at + ID, true)] = sram.slice(at, at + DATA);
  }
  if (parts.length !== COPY || parts.includes(undefined as never)) throw new Error('No hay un guardado entero');
  return { copy, parts };
}

/** El primer bloque, con sus cuatro trozos seguidos. */
export function firstBlock(parts: readonly Uint8Array[]): Uint8Array {
  const block = new Uint8Array(4 * DATA);
  for (let i = 0; i < 4; i++) block.set(parts[i + 1], i * DATA);
  return block;
}

/** `without` y `given`: el cartucho entero, guardado desde el mismo estado sin dar nada y dando `bosses`. */
export function compareEmeraldSaves(without: Uint8Array, given: Uint8Array, bosses: readonly Boss[]): SaveChange[] {
  const changes: SaveChange[] = [];
  const add = (what: string, expected: boolean) => changes.push({ what, expected });
  const [was, is] = [latest(without), latest(given)];
  if (was.copy !== is.copy) add('se ha guardado en otra copia', false);

  const parts = bosses.flatMap((x) => [x, ...(x.steps ?? []), ...Object.values(x.editions ?? {}), ...(x.exit ? [x.exit] : [])]);
  const set = new Set([
    ...parts.flatMap((c) => c.set ?? []),
    ...bosses.flatMap((x) => [
      ...[...(x.gym ?? []), ...(x.exit ? [x.exit.leader] : [])].map((t) => LAYOUT.trainer + t),
      ...(x.badge ? [LAYOUT.badge + x.badge.bit] : []),
      ...(x.tm?.flag ? [x.tm.flag] : []),
    ]),
  ]);
  const clear = new Set(parts.flatMap((c) => c.clear ?? []));
  const vars = new Set(parts.flatMap((c) => [...(c.vars ?? []).map(([id]) => id), ...(c.add ?? [])]));
  const gifts = new Map<number, number>();
  const gift = (item: number, n: number) => gifts.set(item, (gifts.get(item) ?? 0) + n);
  for (const x of bosses) {
    for (const { item } of x.items ?? []) gift(item, 1);
    if (x.tm) gift(x.tm.item, 1);
    for (const { item, quantity = 1 } of x.bonus ?? []) gift(item, quantity);
  }
  const taken = new Set(parts.flatMap((c) => c.take ?? []));

  const [a, b] = [was, is].map((s) => firstBlock(s.parts));
  const [da, db] = [viewOf(a), viewOf(b)];
  const known = new Set<number>();
  const claim = (from: number, size: number) => {
    for (let i = 0; i < size; i++) known.add(from + i);
  };
  for (let id = 0; id < LAYOUT.flagCount; id++) {
    const [x, y] = [a, b].map((s) => (s[LAYOUT.flags + (id >> 3)] >> (id & 7)) & 1);
    if (x !== y) add(`marca 0x${id.toString(16)}: ${x} → ${y}`, (y ? set : clear).has(id));
  }
  claim(LAYOUT.flags, LAYOUT.flagCount / 8);
  for (let i = 0; i < LAYOUT.varCount; i++) {
    const [x, y] = [da, db].map((dv) => dv.getUint16(LAYOUT.vars + 2 * i, true));
    if (x !== y) add(`variable 0x${(LAYOUT.firstVar + i).toString(16)}: ${x} → ${y}`, vars.has(LAYOUT.firstVar + i));
  }
  claim(LAYOUT.vars, LAYOUT.varCount * 2);

  const keys = [was, is].map((s) => viewOf(s.parts[0]).getUint16(KEY, true));
  for (const [name, [at, slots]] of Object.entries(POCKETS)) {
    const held = [da, db].map((dv, n) => {
      const all = new Map<number, number>();
      for (let i = 0; i < slots; i++) {
        const item = dv.getUint16(at + 4 * i, true);
        const quantity = dv.getUint16(at + 4 * i + 2, true) ^ keys[n];
        if (item || quantity) all.set(item, (all.get(item) ?? 0) + quantity);
      }
      return all;
    });
    const before = changes.length;
    for (const item of new Set(held.flatMap((h) => [...h.keys()]))) {
      const [n, m] = held.map((h) => h.get(item) ?? 0);
      if (n !== m) add(`objeto ${item} (${name}): ${n} → ${m}`, m - n === gifts.get(item) || (m < n && taken.has(item)));
    }
    if (changes.length === before && !same(a, b, at, slots * 4)) add(`orden o huecos de ${name}`, false);
    claim(at, slots * 4);
  }

  // Lo demás no puede cambiar: ni en los dos bloques, ni en las cajas, ni en la copia de antes, ni en el resto del cartucho.
  const tell = (one: Uint8Array, two: Uint8Array, where: string, skip: ReadonlySet<number> = new Set()) => {
    const differs = (i: number) => one[i] !== two[i] && !skip.has(i);
    for (let i = 0; i < one.length; i++) {
      if (!differs(i)) continue;
      const start = i;
      while (i + 1 < one.length && differs(i + 1)) i++;
      add(`0x${start.toString(16)}${i > start ? ` a 0x${i.toString(16)}` : ''} ${where}`, false);
    }
  };
  tell(a, b, 'del primer bloque', known);
  const seconds = [was, is].map((s) => {
    const dv = viewOf(s.parts[0]);
    return dv.getUint16(PLAY_TIME, true) * 3600 + dv.getUint8(PLAY_TIME + 2) * 60 + dv.getUint8(PLAY_TIME + 3);
  });
  if (seconds[0] !== seconds[1]) add(`tiempo jugado: ${seconds[0]} s → ${seconds[1]} s`, Math.abs(seconds[1] - seconds[0]) === 1);
  tell(was.parts[0], is.parts[0], 'del segundo bloque', new Set([0, 1, 2, 3, 4].map((i) => PLAY_TIME + i)));
  for (let id = 5; id < COPY; id++) tell(was.parts[id], is.parts[id], `del trozo ${id}, de las cajas`);
  const other = (1 - was.copy) * COPY * SECTOR;
  tell(without.subarray(other, other + COPY * SECTOR), given.subarray(other, other + COPY * SECTOR), 'del guardado de antes');
  tell(without.subarray(2 * COPY * SECTOR), given.subarray(2 * COPY * SECTOR), 'del resto del cartucho');
  return changes;
}

const same = (a: Uint8Array, b: Uint8Array, from: number, size: number) => a.subarray(from, from + size).every((x, i) => x === b[from + i]);
