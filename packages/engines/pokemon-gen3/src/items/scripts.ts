// Los guiones de la ROM: se siguen orden a orden, por sus saltos y sus llamadas, para saber qué objetos dan (ADR 0067). El
// juego tiene 227 órdenes, todas de largo fijo menos la de los combates.
import type { Peek } from '../cartridge';

/** Lo que ocupan los datos de cada orden, desde la 0x00. La de los combates (0x5C) se cuenta aparte. */
const SIZES = [
  0,
  0,
  0,
  0,
  4,
  4,
  5,
  5,
  1,
  1,
  2,
  2,
  0,
  0,
  1,
  5, // 0x00
  2,
  5,
  5,
  5,
  2,
  8,
  4,
  4,
  4,
  4,
  4,
  2,
  2,
  5,
  5,
  5, // 0x10
  8,
  4,
  4,
  4,
  4,
  2,
  4,
  0,
  2,
  2,
  2,
  2,
  4,
  0,
  0,
  2, // 0x20
  0,
  2,
  0,
  3,
  2,
  0,
  2,
  1,
  1,
  7,
  7,
  7,
  2,
  7,
  7,
  7, // 0x30
  7,
  7,
  4,
  0,
  4,
  4,
  4,
  4,
  2,
  4,
  4,
  2,
  2,
  2,
  2,
  6, // 0x40
  8,
  2,
  4,
  2,
  4,
  2,
  4,
  6,
  4,
  4,
  0,
  3,
  0,
  0,
  0,
  0, // 0x50
  2,
  2,
  2,
  6,
  2,
  3,
  0,
  4,
  0,
  0,
  0,
  0,
  0,
  0,
  2,
  4, // 0x60
  5,
  5,
  0,
  4,
  4,
  4,
  0,
  1,
  4,
  14,
  2,
  4,
  2,
  3,
  1,
  3, // 0x70
  3,
  3,
  3,
  3,
  3,
  5,
  4,
  4,
  4,
  2,
  3,
  0,
  0,
  0,
  0,
  2, // 0x80
  5,
  5,
  5,
  3,
  0,
  3,
  2,
  1,
  2,
  2,
  1,
  4,
  2,
  3,
  2,
  2, // 0x90
  0,
  4,
  8,
  0,
  2,
  0,
  1,
  2,
  5,
  4,
  8,
  2,
  4,
  4,
  0,
  4, // 0xA0
  4,
  7,
  0,
  2,
  2,
  2,
  5,
  0,
  4,
  4,
  4,
  5,
  5,
  4,
  4,
  5, // 0xB0
  2,
  2,
  2,
  1,
  7,
  0,
  3,
  1,
  4,
  0,
  0,
  0,
  5,
  2,
  2,
  0, // 0xC0
  2,
  7,
  3,
  2,
  0,
  2,
  0,
  7,
  0,
  0,
  0,
  4,
  1,
  3,
  3,
  4, // 0xD0
  7,
  3,
  5, // 0xE0
];
/** Las órdenes que importan. */
const OP = {
  end: 0x02,
  return: 0x03,
  call: 0x04,
  goto: 0x05,
  gotoIf: 0x06,
  callIf: 0x07,
  gotoStd: 0x08,
  callStd: 0x09,
  returnRam: 0x0c,
  endRam: 0x0d,
  load: 0x1a,
  gotoNative: 0x24,
  setFlag: 0x29,
  clearFlag: 0x2a,
  battle: 0x5c,
} as const;
const STOPS: readonly number[] = [OP.end, OP.return, OP.gotoStd, OP.returnRam, OP.endRam, OP.gotoNative];
/** Un combate: lo que ocupa sin sus punteros, cuántos lleva cada clase y, en las que siguen con otro guion, cuál es. */
const BATTLE = { size: 6, pointers: [2, 3, 3, 1, 3, 2, 4, 3, 4, 2, 2, 2, 2], next: [null, 2, 2, null, null, null, 3, null, 3] } as const;
/** Los guiones comunes que dan un objeto y que lo recogen del suelo. Antes se cargan el objeto y la cantidad. */
const STD = { give: 0, find: 1 } as const;
const LOAD = { size: 5, item: 0x8000, count: 0x8001 } as const;
/** Desde aquí no es un objeto, sino la variable que lo lleva. */
const VARIABLES = 0x4000;
/** Más que las órdenes de cualquier guion. */
const MAX = 4096;
/** Hasta dónde se busca hacia atrás la marca puesta antes de dar algo. */
const BACK = 12;

interface Step {
  at: number;
  op: number;
  next: readonly number[];
  data: DataView;
}
export interface Given {
  item: number;
  count: number;
}
/** `script`: el que lo da. */
export interface Gift extends Given {
  flag: number;
  script: number;
}

function stepAt(peek: Peek, at: number): Step | null {
  const op = peek(at, 1)?.getUint8(0);
  if (op === undefined) return null;
  if (op === OP.battle) {
    const kind = peek(at + 1, 1)?.getUint8(0);
    const pointers = kind === undefined ? undefined : BATTLE.pointers[kind];
    const data = pointers === undefined ? null : peek(at, BATTLE.size + pointers * 4);
    if (!data) return null;
    const own = BATTLE.next[kind!];
    return { at, op, data, next: [own == null ? at + data.byteLength : data.getUint32(BATTLE.size + own * 4, true)] };
  }
  const data = op < SIZES.length ? peek(at, 1 + SIZES[op]) : null;
  if (!data) return null;
  const after = at + data.byteLength;
  if (STOPS.includes(op)) return { at, op, data, next: [] };
  if (op === OP.goto) return { at, op, data, next: [data.getUint32(1, true)] };
  if (op === OP.call) return { at, op, data, next: [data.getUint32(1, true), after] };
  if (op === OP.gotoIf || op === OP.callIf) return { at, op, data, next: [data.getUint32(2, true), after] };
  return { at, op, data, next: [after] };
}

/** Las órdenes a las que se puede llegar. De una llamada no se vuelve: el que da algo dentro de ella pone ahí su marca. Lo que no se entienda se queda fuera, con lo que venga detrás. */
function follow(peek: Peek, script: number): Map<number, Step> {
  const steps = new Map<number, Step>();
  const queue = [script];
  while (queue.length && steps.size < MAX) {
    const at = queue.pop()!;
    const step = steps.has(at) ? null : stepAt(peek, at);
    if (!step) continue;
    steps.set(at, step);
    queue.push(...step.next);
  }
  return steps;
}

/** Si justo antes de `at` se cargan un objeto y una cantidad escritos en el guion, cuáles. */
function loadedBefore(peek: Peek, at: number): Given | null {
  const data = peek(at - 2 * LOAD.size, 2 * LOAD.size);
  if (!data) return null;
  const load = (from: number, to: number) =>
    data.getUint8(from) === OP.load && data.getUint16(from + 1, true) === to ? data.getUint16(from + 3, true) : VARIABLES;
  const [item, count] = [load(0, LOAD.item), load(LOAD.size, LOAD.count)];
  return item && item < VARIABLES && count < VARIABLES ? { item, count } : null;
}

const std = (step: Step | null | undefined) => (step?.op === OP.callStd ? step.data.getUint8(1) : null);

/** El objeto que se recoge con ese guion, si es el de uno del suelo. */
export function foundBy(peek: Peek, script: number): Given | null {
  const call = script + 2 * LOAD.size;
  return std(stepAt(peek, call)) === STD.find ? loadedBefore(peek, call) : null;
}

/** Los objetos que da un guion y la marca con la que se apunta cada uno. `lasts`: si una marca puede decirlo. */
export function giftsIn(peek: Peek, script: number, lasts: (flag: number) => boolean): Gift[] {
  const steps = follow(peek, script);
  const all = [...steps.values()];
  const cleared = new Set(all.filter((s) => s.op === OP.clearFlag).map((s) => s.data.getUint16(1, true)));
  const flagOf = (step: Step): number | null => {
    if (step.op !== OP.setFlag) return null;
    const flag = step.data.getUint16(1, true);
    return lasts(flag) && !cleared.has(flag) ? flag : null;
  };
  const from = new Map<number, Step[]>();
  for (const step of all) for (const next of step.next) from.set(next, [...(from.get(next) ?? []), step]);

  /** La primera que se pone después, sin pasar por otro que se dé. */
  const after = (give: Step): number | null => {
    const queue = [...give.next];
    const seen = new Set<number>();
    for (let at = queue.shift(); at !== undefined; at = queue.shift()) {
      const step = steps.get(at);
      if (!step || seen.has(at)) continue;
      seen.add(at);
      if (std(step) === STD.give) continue;
      const flag = flagOf(step);
      if (flag !== null) return flag;
      queue.push(...step.next);
    }
    return null;
  };
  /** La puesta justo antes: sin saltos por medio, y sin que se llegue por otro lado. */
  const before = (give: Step): number | null => {
    let at = give.at;
    for (let i = 0; i < BACK; i++) {
      const [step, other] = from.get(at) ?? [];
      if (!step || other || step.next.length > 1) return null;
      const flag = flagOf(step);
      if (flag !== null) return flag;
      at = step.at;
    }
    return null;
  };
  return all
    .filter((s) => std(s) === STD.give)
    .toSorted((a, b) => a.at - b.at)
    .flatMap((give) => {
      const given = loadedBefore(peek, give.at);
      const flag = given && (after(give) ?? before(give));
      return given && flag !== null ? [{ ...given, flag, script }] : [];
    });
}
