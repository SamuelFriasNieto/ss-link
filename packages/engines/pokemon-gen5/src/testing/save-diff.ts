// Qué cambia en la partida guardada al dar un jefe, comparada con la misma guardada sin dar nada: para comprobar que solo se
// escribe lo que se debe. Los sitios de la partida van escritos aparte de los del motor, para no repetir sus errores.
import type { Boss } from '@ss-link/family-pokemon';
import { lastCopy } from '../story/cartridge';

export interface SaveChange {
  what: string;
  /** Lo da el jefe, o es lo que cambia siempre al guardar. */
  expected: boolean;
}

/**
 * Las dos copias, una detrás de otra, y los bloques donde escribe la historia, y el del tiempo jugado: su puesto en la tabla de sumas y dónde acaba
 * cada uno. Ahí lleva cuántas veces se ha escrito (el juego solo escribe los que han cambiado) y su suma.
 */
const COPY = 0x24000;
const BLOCKS = [
  { index: 25, end: 0x18dc0 },
  { index: 27, end: 0x19468 },
  { index: 33, end: 0x1c758 },
  { index: 45, end: 0x204ec },
  { index: 52, end: 0x212ec },
];
const [SUMS, TABLE_SUM] = [0x23f00, 0x23f9a];
export const LAYOUT = { VARS: 0x20100, FIRST_VAR: 0x4000, FLAGS: 0x2037c, FLAG_COUNT: 2912, TRAINER_FLAG: 1420, BADGES: 0x21204 };
/** Las fechas de las medallas, la de la última y su brillo, en la tarjeta de entrenador. */
const CARD = { from: 0x1c704, to: 0x1c748 };
/** El tiempo jugado: las horas (u16), los minutos y los segundos. Entre los dos guardados puede cambiar de segundo. */
const PLAY_TIME = 0x19424;
/** Cuándo se guardó, detrás: el año (7 bits), el mes (4), el día (5), la hora (5) y el minuto. Cargar un estado no atrasa el reloj de la consola. */
const SAVED_AT = 0x19428;
const savedAt = (dv: DataView) => {
  const bits = dv.getUint32(SAVED_AT, true);
  return Date.UTC(2000 + (bits & 0x7f), ((bits >> 7) & 0xf) - 1, (bits >> 11) & 0x1f, (bits >> 16) & 0x1f, bits >>> 21);
};
const POCKETS = { objetos: [0x18400, 310], 'objetos clave': [0x188d8, 83], 'MT y MO': [0x18a24, 109], medicinas: [0x18bd8, 48], bayas: [0x18c98, 64] } as const;

/** `without` y `given`: el cartucho entero, guardado desde el mismo estado sin dar nada y dando `bosses`. */
export function compareSaves(without: Uint8Array, given: Uint8Array, bosses: readonly Boss[]): SaveChange[] {
  if (lastCopy(without) === null || lastCopy(given) === null) throw new Error('No hay un guardado que cuadre en las dos partidas');
  const [a, b] = [without, given].map((s) => new DataView(s.buffer, s.byteOffset, s.byteLength));
  const changes: SaveChange[] = [];
  const add = (what: string, expected: boolean) => changes.push({ what, expected });

  const parts = bosses.flatMap((x) => [x, ...(x.steps ?? []), ...Object.values(x.editions ?? {})]);
  const set = new Set([
    ...parts.flatMap((c) => c.set ?? []),
    ...bosses.flatMap((x) => [...(x.gym ?? []), ...(x.exit ? [x.exit.leader] : [])].map((t) => LAYOUT.TRAINER_FLAG + t)),
  ]);
  const clear = new Set(parts.flatMap((c) => c.clear ?? []));
  const vars = new Set(parts.flatMap((c) => (c.vars ?? []).map(([id]) => id)));
  const badges = new Set(bosses.flatMap((x) => (x.badge ? [x.badge.bit] : [])));
  const gifts = new Map<number, number>();
  for (const x of bosses) {
    for (const item of [...(x.items ?? []).map((i) => i.item), ...(x.tm ? [x.tm.item] : [])]) gifts.set(item, 1);
    for (const { item, quantity = 1 } of x.bonus ?? []) gifts.set(item, (gifts.get(item) ?? 0) + quantity);
  }

  /** Los bytes que ya se han mirado por lo que significan. */
  const known = new Set<number>();
  const claim = (from: number, size: number) => {
    for (let i = 0; i < size; i++) known.add(from + i);
  };
  const bits = (from: number, count: number, say: (bit: number, is: number) => void) => {
    for (let i = 0; i < count; i++) {
      const [was, is] = [a, b].map((dv) => (dv.getUint8(from + (i >> 3)) >> (i & 7)) & 1);
      if (was !== is) say(i, is);
    }
    claim(from, count / 8);
  };

  bits(LAYOUT.BADGES, 8, (bit, is) => add(`medalla ${bit}: ${1 - is} → ${is}`, is === 1 && badges.has(bit)));
  bits(LAYOUT.FLAGS, LAYOUT.FLAG_COUNT, (id, is) => add(`marca ${id}: ${1 - is} → ${is}`, (is ? set : clear).has(id)));
  for (let at = LAYOUT.VARS; at < LAYOUT.FLAGS; at += 2) {
    const [was, is] = [a, b].map((dv) => dv.getUint16(at, true));
    const id = LAYOUT.FIRST_VAR + (at - LAYOUT.VARS) / 2;
    if (was !== is) add(`variable 0x${id.toString(16)}: ${was} → ${is}`, vars.has(id));
  }
  claim(LAYOUT.VARS, LAYOUT.FLAGS - LAYOUT.VARS);

  if (!same(without, given, CARD.from, CARD.to - CARD.from)) add('fecha y brillo de las medallas en la tarjeta', badges.size > 0);
  claim(CARD.from, CARD.to - CARD.from);

  const [was, is] = [a, b].map((dv) => dv.getUint16(PLAY_TIME, true) * 3600 + dv.getUint8(PLAY_TIME + 2) * 60 + dv.getUint8(PLAY_TIME + 3));
  if (was !== is) add(`tiempo jugado: ${was} s → ${is} s`, is - was === 1);
  claim(PLAY_TIME, 4);
  const [before, after] = [a, b].map(savedAt);
  const date = (at: number) => new Date(at).toISOString().slice(0, 16).replace('T', ' ');
  if (before !== after) add(`guardada el ${date(before)} → ${date(after)}`, Math.abs(after - before) === 60_000);
  claim(SAVED_AT, 4);

  for (const [name, [at, slots]] of Object.entries(POCKETS)) {
    const [was, is] = [a, b].map((dv) => {
      const held = new Map<number, number>();
      for (let i = 0; i < slots; i++) {
        const [item, quantity] = [dv.getUint16(at + 4 * i, true), dv.getUint16(at + 4 * i + 2, true)];
        if (item || quantity) held.set(item, (held.get(item) ?? 0) + quantity);
      }
      return held;
    });
    const before = changes.length;
    for (const item of new Set([...was.keys(), ...is.keys()])) {
      const [n, m] = [was.get(item) ?? 0, is.get(item) ?? 0];
      if (n !== m) add(`objeto ${item} (${name}): ${n} → ${m}`, m - n === gifts.get(item));
    }
    if (changes.length === before && !same(without, given, at, slots * 4)) add(`orden o huecos de ${name}`, false);
    claim(at, slots * 4);
  }

  let sums = false;
  for (const { index, end } of BLOCKS) {
    for (const [at, size] of [
      [end, 4],
      [SUMS + 2 * index, 2],
    ]) {
      sums ||= !same(without, given, at, size);
      claim(at, size);
    }
  }
  if (sums || !same(without, given, TABLE_SUM, 2)) add('sumas de comprobación y contadores de los bloques', true);
  claim(TABLE_SUM, 2);

  // Lo demás de la primera copia no puede cambiar, y la segunda tiene que ser igual que la primera.
  const tell = (from: number, to: number, where: string, differs: (i: number) => boolean) => {
    for (let i = from; i < to; i++) {
      if (!differs(i)) continue;
      const start = i;
      while (i + 1 < to && differs(i + 1)) i++;
      add(`0x${start.toString(16)}${i > start ? ` a 0x${i.toString(16)}` : ''} ${where}`, false);
    }
  };
  tell(0, COPY, 'de la partida', (i) => without[i] !== given[i] && !known.has(i));
  tell(COPY, 2 * COPY, 'de la segunda copia', (i) => (without[i] === without[i - COPY] ? given[i] !== given[i - COPY] : given[i] !== without[i]));
  tell(2 * COPY, given.length, 'del cartucho', (i) => without[i] !== given[i]);
  return changes;
}

const same = (a: Uint8Array, b: Uint8Array, from: number, size: number) => a.subarray(from, from + size).every((x, i) => x === b[from + i]);
