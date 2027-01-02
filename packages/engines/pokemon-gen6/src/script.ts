// Los guiones del juego, los de cada mapa y los comunes (`a/0/3/1`): programas de Pawn (AMX) compilados, con las celdas
// comprimidas. Aquí no se ejecutan: se mira qué llamadas hay en cada función, y con qué datos. Sirve para cualquier cosa que
// haya que saber de ellos; qué es un regalo lo dice `items/gifts.ts`.

/** Lo que un guion pide al juego va por el número que sale del nombre, que la ROM no trae: estos se han reconocido por lo que hacen. */
export const NATIVE = {
  giveItem: 2769510366,
  setFlag: 323040406,
  clearFlag: 2899033047,
  getFlag: 322808426,
  /** En qué juego se está: `GameVersion.number`. En Rubí Omega y Zafiro Alfa se pide con otro nombre. */
  gameVersion: 3949628590,
  gameVersionOras: 1245588118,
} as const;

const MAGIC = 0xf1e0;
/** La cabecera: el tamaño del archivo, y dónde empiezan el código, los datos y lo que va detrás; la función de entrada (`cip`) y la tabla de peticiones. */
const HEADER = { size: 0x00, magic: 0x04, code: 0x0c, data: 0x10, heap: 0x14, cip: 0x1c, natives: 0x24, libraries: 0x28, length: 0x3c } as const;
/** Las órdenes que se miran. Algunas llevan su dato en los 16 bits altos de la misma celda. */
const OP = {
  pushConst: 0x27,
  proc: 0x2e,
  retn: 0x30,
  call: 0x31,
  jump: 0x33,
  jumpIfZero: 0x35,
  switch: 0x81,
  cases: 0x82,
  native: 0x87,
  pushConstPacked: 0xbc,
  pushLocalPacked: 0xbe,
  equalsPacked: 0xc9,
} as const;
/** Los datos que recibe una función empiezan en esa celda de su marco. */
const FIRST_PARAM = 3;

/** Lo que se le da a una función: un número, o el dato que ha recibido la que llama (`param`, desde 0). */
export type Arg = number | { param: number };

export interface Call {
  /** En qué celda del código está. */
  at: number;
  /** Lo que se pide al juego (`NATIVE`), o dónde empieza la función del guion a la que se llama. */
  native?: number;
  target?: number;
  /** Los que se saben: se acaba en el primero que sale de una cuenta. */
  args: Arg[];
}

export interface ScriptFunction {
  start: number;
  calls: Call[];
}

export interface Script {
  code: Int32Array;
  data: Int32Array;
  /** Por dónde empieza. */
  entry: number;
  functions: ScriptFunction[];
}

/** Cada celda va en trozos de 7 bits, el más alto delante; el bit 7 dice que sigue, y el 6 del primero es el signo. */
function decompress(bytes: Uint8Array, count: number): Int32Array | null {
  if (count > bytes.length) return null; // cada una ocupa un byte o más
  const cells = new Int32Array(count);
  let at = 0;
  for (let i = 0; i < count; i++) {
    if (at >= bytes.length) return null;
    let value = bytes[at] & 0x40 ? -1 : 0;
    let byte: number;
    do {
      if (at >= bytes.length) return null;
      byte = bytes[at++];
      value = (value << 7) | (byte & 0x7f);
    } while (byte & 0x80);
    cells[i] = value;
  }
  return cells;
}

/** Lo que se ha apilado justo antes de `at`, el último delante. */
function pushed(code: Int32Array, at: number): Arg[] {
  const args: Arg[] = [];
  for (let i = at - 1; i > 0; i--) {
    const op = code[i] & 0xffff;
    if (op === OP.pushConstPacked) args.push(code[i] >> 16);
    else if (code[i - 1] === OP.pushConst) args.push(code[i--]);
    else if (op === OP.pushLocalPacked) args.push({ param: (code[i] >> 18) - FIRST_PARAM });
    else break;
  }
  return args;
}

/** Los trozos del código que en ese juego no se ejecutan: «si es X, esto; si no, aquello». */
function otherGame(code: Int32Array, natives: readonly number[], game: number): (at: number) => boolean {
  const asks: readonly number[] = [NATIVE.gameVersion, NATIVE.gameVersionOras];
  const skipped: [from: number, to: number][] = [];
  for (let at = 0; at + 7 < code.length; at++) {
    if (code[at] !== OP.native || !asks.includes(natives[code[at + 1]])) continue;
    const [equals, test, distance] = code.subarray(at + 5, at + 8);
    if ((equals & 0xffff) !== OP.equalsPacked || test !== OP.jumpIfZero) continue;
    const no = at + 6 + (distance >> 2);
    if (equals >> 16 !== game) skipped.push([at + 8, no]);
    else if (code[no - 2] === OP.jump) skipped.push([no, no - 2 + (code[no - 1] >> 2)]);
  }
  return (at) => skipped.some(([from, to]) => at >= from && at < to);
}

/** Abre un guion, o null si no lo es. Con `game` (`GameVersion.number`) faltan las llamadas que solo hace el otro juego. */
export function openScript(file: Uint8Array, game?: number): Script | null {
  if (file.length < HEADER.length) return null;
  const view = new DataView(file.buffer, file.byteOffset, file.byteLength);
  const u32 = (at: number) => view.getUint32(at, true);
  const [size, codeAt, dataAt, heapAt, nativesAt, librariesAt] = [HEADER.size, HEADER.code, HEADER.data, HEADER.heap, HEADER.natives, HEADER.libraries].map(
    u32,
  );
  if (
    view.getUint16(HEADER.magic, true) !== MAGIC ||
    size > file.length ||
    codeAt > size ||
    dataAt < codeAt ||
    heapAt < dataAt ||
    librariesAt < nativesAt ||
    librariesAt > size
  )
    return null;
  const cells = decompress(file.subarray(codeAt, size), (heapAt - codeAt) >> 2);
  if (!cells) return null;
  const code = cells.subarray(0, (dataAt - codeAt) >> 2);
  const natives = Array.from({ length: (librariesAt - nativesAt) >> 3 }, (_, i) => u32(nativesAt + i * 8 + 4));

  const elsewhere = game === undefined ? () => false : otherGame(code, natives, game);
  const functions: ScriptFunction[] = [];
  for (let at = 1; at < code.length; at++) {
    if (code[at] === OP.proc && (at === 1 || (code[at - 1] & 0xffff) === OP.retn)) functions.push({ start: at, calls: [] });
    const calls = functions.at(-1)?.calls;
    if (!calls || elsewhere(at)) continue;
    if (code[at] === OP.native && natives[code[at + 1]] !== undefined) {
      calls.push({ at, native: natives[code[at + 1]], args: pushed(code, at).slice(0, code[at + 2] >> 2) });
    } else if (code[at] === OP.call) {
      const target = at + (code[at + 1] >> 2);
      if (code[target] !== OP.proc) continue; // no era una orden, sino el dato de otra
      // Lo último que se apila es cuánto ocupa lo demás.
      const [bytes, ...args] = pushed(code, at);
      calls.push({ at, target, args: typeof bytes === 'number' ? args.slice(0, bytes >> 2) : [] });
    }
  }
  return { code, data: cells.subarray(code.length), entry: u32(HEADER.cip) >> 2, functions };
}

/** Qué funciones corre cada guion del archivo, por su número: la de entrada reparte, y las demás se llaman unas a otras. */
export function scriptRoutes({ code, entry, functions }: Script): Map<number, Set<number>> {
  const routes = new Map<number, Set<number>>();
  const main = functions.find((f) => f.start === entry);
  let pick = entry;
  while (pick < code.length && code[pick] !== OP.switch) pick++;
  const table = pick + (code[pick + 1] >> 2);
  if (!main || code[table] !== OP.cases) return routes;
  const cases = Array.from({ length: code[table + 1] }, (_, i) => {
    const at = table + 3 + i * 2;
    return { script: code[at], from: at + (code[at + 1] >> 2) };
  });
  const ends = [...cases.map((c) => c.from), table].sort((a, b) => a - b);
  const byStart = new Map(functions.map((f) => [f.start, f]));
  const targets = (calls: readonly Call[]) => calls.flatMap((c) => c.target ?? []);
  for (const { script, from } of cases) {
    const to = ends.find((end) => end > from) ?? table;
    const reached = new Set<number>();
    const next = targets(main.calls.filter((c) => c.at >= from && c.at < to));
    for (let start = next.pop(); start !== undefined; start = next.pop()) {
      if (reached.has(start)) continue;
      reached.add(start);
      next.push(...targets(byStart.get(start)?.calls ?? []));
    }
    routes.set(script, reached);
  }
  return routes;
}
