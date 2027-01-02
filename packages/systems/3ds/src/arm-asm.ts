// Un ensamblador mínimo de ARM, el código de 32 bits en el que están hechos los juegos de 3DS. El código que se mete en
// un juego lleva dentro las direcciones de sus funciones, que cambian de una versión a otra: se ensambla con las de la
// versión que hay (ADR 0038). Solo entiende las instrucciones que usa ese código: con otra, falla.

export interface Assembled {
  bytes: Uint8Array;
  labels: Record<string, number>;
}

const REGISTERS: Record<string, number> = { sp: 13, lr: 14, pc: 15 };
const CONDITIONS = ['eq', 'ne', 'hs', 'lo', 'mi', 'pl', 'vs', 'vc', 'hi', 'ls', 'ge', 'lt', 'gt', 'le'];
const ALWAYS = 14;
const CONDITION = `(${CONDITIONS.join('|')})?`;
/** Las de calcular, por su número: `d`, las que guardan en un registro sin partir de otro; `n`, las que solo comparan. */
const DATA: Record<string, { op: number; kind?: 'd' | 'n' }> = {
  and: { op: 0 },
  eor: { op: 1 },
  sub: { op: 2 },
  rsb: { op: 3 },
  add: { op: 4 },
  orr: { op: 12 },
  bic: { op: 14 },
  mov: { op: 13, kind: 'd' },
  mvn: { op: 15, kind: 'd' },
  tst: { op: 8, kind: 'n' },
  cmp: { op: 10, kind: 'n' },
  cmn: { op: 11, kind: 'n' },
};
const SHIFTS = ['lsl', 'lsr', 'asr'];

const CALC = new RegExp(`^(${Object.keys(DATA).join('|')})(s?)${CONDITION}$`);
const SHIFT = new RegExp(`^(${SHIFTS.join('|')})(s?)${CONDITION}$`);
const ACCESS = new RegExp(`^(ldr|str)(b|h)?${CONDITION}$`);
const LOAD_FLOAT = new RegExp(`^vldr${CONDITION}$`);
const LIST = new RegExp(`^(push|pop)${CONDITION}$`);
const JUMP = new RegExp(`^(bl|b)${CONDITION}$`);
const JUMP_REGISTER = new RegExp(`^(blx|bx)${CONDITION}$`);
const MULTIPLY = new RegExp(`^mul(s?)${CONDITION}$`);

const POOL = '.pool';
const NOP = 0xe320f000;

const bad = (line: string): never => {
  throw new Error(`no sé ensamblar «${line}»`);
};
const conditionOf = (name: string | undefined) => (name ? CONDITIONS.indexOf(name) : ALWAYS);

/** Lo que va en un salto de `at` a `to`, o null si no llega o no es una instrucción ARM. */
function distance(at: number, to: number): number | null {
  const words = (to - (at + 8)) / 4;
  return Number.isInteger(words) && words >= -0x800000 && words < 0x800000 ? words & 0xffffff : null;
}

function jump(link: number, at: number, to: number): Uint8Array {
  const words = distance(at, to);
  if (words === null) throw new Error(`un salto de 0x${at.toString(16)} a 0x${to.toString(16)} queda demasiado lejos`);
  return new Uint8Array(Uint32Array.of((link | words) >>> 0).buffer);
}
/** `bl`: llama a `to` desde `at`. */
export const callTo = (at: number, to: number) => jump(0xeb000000, at, to);
/** `b`: salta a `to` desde `at`, sin volver. */
export const jumpTo = (at: number, to: number) => jump(0xea000000, at, to);

/** Separa por las comas que no van dentro de corchetes ni de llaves. */
const split = (text: string) => (text ? text.split(/,(?![^[{]*[\]}])/).map((part) => part.trim()) : []);

/**
 * `symbols`: los nombres que el código usa en `ldr rX, =nombre` y en los saltos. Una línea por instrucción; `nombre:` es
 * una etiqueta, y lo que va detrás de `;`, un comentario. `origin` es dónde va a estar. Las constantes van al final, y
 * también donde ponga `.pool`: una instrucción solo alcanza a las que tiene a menos de 4 KB por delante.
 */
export function assemble(source: string, origin: number, symbols: Record<string, number> = {}): Assembled {
  if (origin % 4) throw new Error('el código tiene que empezar en un múltiplo de 4');
  const lines = source
    .split('\n')
    .map((l) => l.replace(/;.*/, '').trim())
    .filter(Boolean);
  if (lines.at(-1) !== POOL) lines.push(POOL);
  const labels: Record<string, number> = {};
  /** Cada tabla de constantes: dónde empieza y qué lleva, tal como se escribe. */
  const pools: { at: number; constants: string[] }[] = [];
  let at = origin;
  let constants: string[] = [];
  for (const line of lines) {
    const label = /^(\w+):$/.exec(line)?.[1];
    const constant = /^ldr\w*\s.*,\s*=(-?\w+)$/.exec(line)?.[1];
    if (line === POOL) {
      pools.push({ at, constants });
      at += constants.length * 4;
      constants = [];
    } else if (label === undefined) at += 4;
    else if (label in labels) throw new Error(`la etiqueta «${label}» está dos veces`);
    else labels[label] = at;
    if (constant !== undefined && !constants.includes(constant)) constants.push(constant);
  }

  const encode = (line: string, pc: number): number => {
    const fail = () => bad(line);
    const [, op, rest] = /^(\w+)\s*(.*)$/.exec(line) ?? fail();
    const args = split(rest);
    const count = (...sizes: number[]) => sizes.includes(args.length) || fail();
    const reg = (text: string): number => {
      const n = REGISTERS[text] ?? (/^r\d+$/.test(text) ? Number(text.slice(1)) : NaN);
      return n <= 15 ? n : fail();
    };
    const value = (text: string): number => {
      const n = text in symbols ? symbols[text] : text in labels ? labels[text] : Number(text);
      return text !== '' && Number.isInteger(n) ? n : fail();
    };
    /** Un número de 0 a `max`. */
    const small = (text: string, max: number, min = 0): number => {
      const n = text.startsWith('#') ? value(text.slice(1)) : fail();
      return n >= min && n <= max ? n : fail();
    };
    /** Un registro, quizá desplazado: `r1` o `r1, lsl #2`. */
    const shifted = (register: string, shift?: string): number => {
      if (shift === undefined) return reg(register);
      const [, how, by] = /^(\w+)\s+(#\w+)$/.exec(shift) ?? fail();
      const type = SHIFTS.indexOf(how);
      return type < 0 ? fail() : (small(by, 31, 1) << 7) | (type << 5) | reg(register);
    };
    /** Un número solo se puede escribir si son 8 bits, girados un número par de veces. */
    const operand = (text: string, shift?: string): number => {
      if (!text.startsWith('#')) return shifted(text, shift);
      const n = small(text, 0xffffffff);
      for (let turn = 0; shift === undefined && turn < 16; turn++) {
        const byte = turn ? ((n << (turn * 2)) | (n >>> (32 - turn * 2))) >>> 0 : n;
        if (byte < 0x100) return 0x02000000 | (turn << 8) | byte;
      }
      return fail();
    };
    const word = (condition: string | undefined, bits: number) => ((conditionOf(condition) << 28) | bits) >>> 0;

    if (op === 'nop') return (count(0), NOP);

    const calc = CALC.exec(op);
    if (calc) {
      const { op: number, kind } = DATA[calc[1]];
      if (kind === 'n' && calc[2]) return fail();
      count(...(kind ? [2, 3] : [3, 4]));
      const first = reg(args[0]);
      const registers = kind === 'd' ? first << 12 : kind === 'n' ? first << 16 : (reg(args[1]) << 16) | (first << 12);
      const flags = kind === 'n' || calc[2] ? 1 << 20 : 0;
      return word(calc[3], (number << 21) | flags | registers | operand(args[kind ? 1 : 2], args[kind ? 2 : 3]));
    }
    const shift = SHIFT.exec(op);
    if (shift) {
      count(3);
      return word(shift[3], (13 << 21) | (shift[2] ? 1 << 20 : 0) | (reg(args[0]) << 12) | shifted(args[1], `${shift[1]} ${args[2]}`));
    }
    const multiply = MULTIPLY.exec(op);
    if (multiply) {
      count(3);
      return word(multiply[2], (multiply[1] ? 1 << 20 : 0) | (reg(args[0]) << 16) | (reg(args[2]) << 8) | 0x90 | reg(args[1]));
    }

    const access = ACCESS.exec(op);
    if (access) {
      count(2);
      const [, kind, size, condition] = access;
      const target = (kind === 'ldr' ? 1 << 20 : 0) | (reg(args[0]) << 12);
      if (args[1].startsWith('=')) {
        const pool = kind === 'ldr' && !size ? pools.find((p) => p.at > pc)! : fail();
        const index = pool.constants.indexOf(args[1].slice(1));
        if (index < 0) return fail();
        const offset = pool.at + index * 4 - (pc + 8);
        // La constante puede ir justo detrás de la instrucción, por debajo de lo que el procesador cuenta como «aquí».
        return Math.abs(offset) < 0x1000 ? word(condition, 0x050f0000 | target | (offset < 0 ? 0 : 1 << 23) | Math.abs(offset)) : fail();
      }
      const [base, index = '#0', by, ...more] = split(/^\[(.*)\]$/.exec(args[1])?.[1] ?? fail());
      if (more.length) return fail();
      const bits = (1 << 24) | target | (reg(base) << 16);
      const half = size === 'h';
      if (!index.startsWith('#')) {
        if (half) return by === undefined ? word(condition, bits | (1 << 23) | 0xb0 | reg(index)) : fail();
        return word(condition, bits | (1 << 23) | 0x06000000 | (size ? 1 << 22 : 0) | shifted(index, by));
      }
      if (by !== undefined) return fail();
      const negative = index.startsWith('#-');
      const offset = small(negative ? `#${index.slice(2)}` : index, half ? 0xff : 0xfff);
      const up = negative ? 0 : 1 << 23;
      if (half) return word(condition, bits | up | (1 << 22) | ((offset & 0xf0) << 4) | 0xb0 | (offset & 0xf));
      return word(condition, bits | up | 0x04000000 | (size ? 1 << 22 : 0) | offset);
    }

    const float = LOAD_FLOAT.exec(op);
    if (float) {
      count(2);
      const target = Number(/^s(\d+)$/.exec(args[0])?.[1] ?? fail());
      const [base, index = '#0', ...more] = split(/^\[(.*)\]$/.exec(args[1])?.[1] ?? fail());
      const negative = index.startsWith('#-');
      const offset = small(negative ? `#${index.slice(2)}` : index, 0x3fc);
      if (target > 31 || more.length || offset % 4) return fail();
      return word(float[1], 0x0d100a00 | (negative ? 0 : 1 << 23) | ((target & 1) << 22) | (reg(base) << 16) | ((target >> 1) << 12) | (offset / 4));
    }

    const list = LIST.exec(op);
    if (list) {
      const inside = split((/^\{(.*)\}$/.exec(rest) ?? fail())[1]);
      const mask = inside.reduce((all, item) => {
        const [from, to = from, ...more] = item.split('-').map(reg);
        if (more.length || to < from) return fail();
        for (let r = from; r <= to; r++) all |= 1 << r;
        return all;
      }, 0);
      return mask ? word(list[2], (list[1] === 'push' ? 0x092d0000 : 0x08bd0000) | mask) : fail();
    }

    const jumps = JUMP.exec(op);
    if (jumps) {
      count(1);
      const words = distance(pc, value(args[0]));
      return words === null ? fail() : word(jumps[2], (jumps[1] === 'bl' ? 0x0b000000 : 0x0a000000) | words);
    }
    const register = JUMP_REGISTER.exec(op);
    if (!register) return fail();
    count(1);
    return word(register[2], (register[1] === 'blx' ? 0x012fff30 : 0x012fff10) | reg(args[0]));
  };

  const out: number[] = [];
  let done = 0;
  for (const line of lines) {
    if (line === POOL) for (const constant of pools[done++].constants) out.push(poolValue(constant, symbols, labels));
    else if (!line.endsWith(':')) out.push(encode(line, origin + out.length * 4));
  }
  return { bytes: new Uint8Array(Uint32Array.from(out).buffer), labels };
}

function poolValue(text: string, symbols: Record<string, number>, labels: Record<string, number>): number {
  // `Number` no entiende un hexadecimal negativo.
  const n = text in symbols ? symbols[text] : text in labels ? labels[text] : text.startsWith('-') ? -Number(text.slice(1)) : Number(text);
  return Number.isInteger(n) && n >= -0x80000000 && n <= 0xffffffff ? n >>> 0 : bad(`ldr =${text}`);
}
