// Guiones de mentira, como los compila el juego: funciones seguidas, saltos relativos y celdas comprimidas.
import { NATIVE } from '../script';

type Step =
  | { op: 'push'; value: number }
  | { op: 'pushLocal'; offset: number }
  | { op: 'call'; to: string; args?: readonly number[] }
  | { op: 'native'; hash: number; args?: readonly number[] }
  | { op: 'ifGame'; asks: number; game: number; then: readonly Step[]; otherwise: readonly Step[] };

export const call = (to: string, ...args: number[]): Step => ({ op: 'call', to, args });
export const native = (hash: number, ...args: number[]): Step => ({ op: 'native', hash, args });
export const setFlag = (flag: number) => native(NATIVE.setFlag, flag);
export const clearFlag = (flag: number) => native(NATIVE.clearFlag, flag);
const asking =
  (asks: number) =>
  (game: number, then: readonly Step[], otherwise: readonly Step[]): Step => ({ op: 'ifGame', asks, game, then, otherwise });
export const ifGame = asking(NATIVE.gameVersion);
/** Lo mismo en los guiones de Rubí Omega y Zafiro Alfa, que lo piden con otro número. */
export const ifGameOras = asking(NATIVE.gameVersionOras);

/** Dan un objeto como en el juego: una sin apuntarlo, y otra con la marca que recibe en tercer lugar. */
const GIVE: Record<string, readonly Step[]> = {
  give: [native(NATIVE.giveItem)],
  giveOnce: [native(NATIVE.giveItem), { op: 'pushLocal', offset: 0x14 }, { op: 'native', hash: NATIVE.setFlag }],
};

const PACKED = 0x10000;
const push = (value: number) => (value >= 0 && value < 0x8000 ? [value * PACKED + 0xbc] : [0x27, value]);

/** Cada celda, en trozos de 7 bits, el más alto delante, y con su signo en el primero. */
function compress(cells: readonly number[]): number[] {
  return cells.flatMap((cell) => {
    const value = cell | 0;
    const parts = [value & 0x7f];
    let rest = value >> 7;
    while (!((rest === 0 && !(parts[0] & 0x40)) || (rest === -1 && parts[0] & 0x40))) {
      parts.unshift((rest & 0x7f) | 0x80);
      rest >>= 7;
    }
    return parts;
  });
}

/** `scripts`: qué función corre cada guion. `data`: las celdas de detrás del código. */
export function scriptFile({
  functions = {},
  scripts = {},
  data = [],
}: {
  functions?: Record<string, readonly Step[]>;
  scripts?: Record<number, string>;
  data?: readonly number[];
}): Uint8Array {
  const natives: number[] = [];
  const code: number[] = [0xd2];
  const starts: Record<string, number> = {};
  const calls: { at: number; to: string }[] = [];
  const emit = (steps: readonly Step[]) => {
    for (const step of steps) {
      if (step.op === 'push') code.push(...push(step.value));
      else if (step.op === 'pushLocal') code.push(step.offset * PACKED + 0xbe);
      else if (step.op === 'ifGame') {
        if (!natives.includes(step.asks)) natives.push(step.asks);
        code.push(0x87, natives.indexOf(step.asks), 0, 0xfffc00b1, 0xfffc00a4, step.game * PACKED + 0xc9);
        const test = code.push(0x35, 0) - 2;
        emit(step.then);
        const jump = code.push(0x33, 0) - 2;
        code[test + 1] = (code.length - test) * 4;
        emit(step.otherwise);
        code[jump + 1] = (code.length - jump) * 4;
      } else {
        for (const arg of [...(step.args ?? [])].reverse()) code.push(...push(arg));
        const size = (step.args?.length ?? 0) * 4;
        if (step.op === 'call') {
          code.push(...push(size));
          calls.push({ at: code.push(0x31, 0) - 2, to: step.to });
        } else {
          if (!natives.includes(step.hash)) natives.push(step.hash);
          code.push(0x87, natives.indexOf(step.hash), step.args ? size : 4);
        }
      }
    }
  };
  for (const [name, steps] of Object.entries({ ...GIVE, ...functions })) {
    starts[name] = code.length;
    code.push(0x2e);
    emit(steps);
    code.push(0x59, 0x30);
  }
  // El reparto: según el guion que se pide, una función u otra.
  const entry = code.length;
  const entries = Object.entries(scripts);
  code.push(0x2e, 0xfc00a2);
  const pick = code.push(0x81, 0) - 2;
  const cases = entries.map(([id, to]) => {
    const at = code.length;
    emit([call(to)]);
    code.push(0x33, 0);
    return { id: Number(id), at };
  });
  code[pick + 1] = (code.length - pick) * 4;
  code.push(0x82, cases.length, 0);
  for (const { id, at } of cases) {
    const cell = code.length;
    code.push(id, (at - cell) * 4);
  }
  code.push(0x59, 0x30);
  for (const { at, to } of calls) code[at + 1] = (starts[to] - at) * 4;

  const from = 0x3c + natives.length * 8;
  const body = compress([...code, ...data]);
  const file = new Uint8Array(from + body.length);
  const view = new DataView(file.buffer);
  view.setInt32(0, file.length, true);
  view.setUint16(4, 0xf1e0, true);
  view.setUint16(10, 8, true);
  const end = from + (code.length + data.length) * 4;
  [from, from + code.length * 4, end, end + 0x1000, entry * 4, 0x3c, 0x3c, from].forEach((value, i) => view.setUint32(12 + i * 4, value, true));
  natives.forEach((hash, i) => view.setUint32(0x3c + i * 8 + 4, hash, true));
  file.set(body, from);
  return file;
}
