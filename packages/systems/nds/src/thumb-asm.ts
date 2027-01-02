// Un ensamblador mínimo de Thumb, el código de 16 bits de la DS. El código que se mete en el juego lleva dentro las
// direcciones de sus funciones, que cambian de una versión a otra: se ensambla al arrancar, con las de la versión que
// hay, y así es uno solo para todas (ADR 0038). Solo entiende las instrucciones que usa ese código: con otra, falla.

export interface Assembled {
  bytes: Uint8Array;
  labels: Record<string, number>;
}

const REGISTER: Record<string, number> = { sp: 13, lr: 14, pc: 15 };
const CONDITIONS = ['beq', 'bne', 'bhs', 'blo', 'bmi', 'bpl', 'bvs', 'bvc', 'bhi', 'bls', 'bge', 'blt', 'bgt', 'ble'];

const POOL = '.pool';

const bad = (line: string): never => {
  throw new Error(`no sé ensamblar «${line}»`);
};

/**
 * `symbols`: los nombres que el código usa en `ldr rX, =nombre`. Una línea por instrucción; `nombre:` es una etiqueta, y
 * lo que va detrás de `;`, un comentario. `origin` es dónde va a estar, múltiplo de 4. Las constantes van al final, y
 * también donde ponga `.pool`: una instrucción solo alcanza a las que tiene a menos de 1 KB por delante.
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
  let size = 0;
  let constants: string[] = [];
  for (const line of lines) {
    const label = /^(\w+):$/.exec(line)?.[1];
    const constant = /^ldr\s.*=(\w+)$/.exec(line)?.[1];
    if (line === POOL) {
      size = (size + 3) & ~3;
      pools.push({ at: origin + size, constants });
      size += constants.length * 4;
      constants = [];
    } else if (label === undefined) size += line.startsWith('bl ') ? 4 : 2;
    else if (label in labels) throw new Error(`la etiqueta «${label}» está dos veces`);
    else labels[label] = origin + size;
    if (constant !== undefined && !constants.includes(constant)) constants.push(constant);
  }
  const out: number[] = [];

  const reg = (text: string | undefined, line: string, max = 7): number => {
    const n = text === undefined ? NaN : (REGISTER[text] ?? (/^r\d+$/.test(text) ? Number(text.slice(1)) : NaN));
    return n <= max ? n : bad(line);
  };
  const value = (text: string, line: string): number => {
    const n = text in symbols ? symbols[text] : text in labels ? labels[text] : Number(text);
    return Number.isInteger(n) ? n >>> 0 : bad(line);
  };
  /** Un número dentro de lo que cabe en la instrucción, dividido por `scale`. */
  const imm = (text: string | undefined, bits: number, scale: number, line: string): number => {
    const n = text?.startsWith('#') ? value(text.slice(1), line) : NaN;
    return n % scale === 0 && n / scale < 1 << bits ? n / scale : bad(line);
  };
  const jump = (text: string, bits: number, pc: number, line: string): number => {
    const distance = text in labels ? (labels[text] - (pc + 4)) / 2 : bad(line);
    const half = 1 << (bits - 1);
    return distance >= -half && distance < half ? distance & ((1 << bits) - 1) : bad(line);
  };

  const encode = (line: string, pc: number): number => {
    const [, op, rest = ''] = /^(\w+)\s*(.*)$/.exec(line) ?? bad(line);
    const list = /^\{(.*)\}$/
      .exec(rest)?.[1]
      .split(',')
      .map((r) => r.trim());
    if (op === 'push' || op === 'pop') {
      const extra = op === 'push' ? 'lr' : 'pc';
      return (op === 'push' ? 0xb400 : 0xbc00) | (list ?? bad(line)).reduce((m, r) => m | (r === extra ? 0x100 : 1 << reg(r, line)), 0);
    }
    const memory = /^(\w+),\s*\[(\w+)(?:,\s*(#?\w+))?\]$/.exec(rest);
    if (memory) {
      const [, d, base, offset = '#0'] = memory;
      const rd = reg(d, line);
      const index = offset.startsWith('#') ? null : reg(offset, line);
      if (base === 'sp') return (op === 'str' ? 0x9000 : op === 'ldr' ? 0x9800 : bad(line)) | (rd << 8) | imm(offset, 8, 4, line);
      const rb = reg(base, line);
      const byIndex: Record<string, number> = { str: 0x5000, strh: 0x5200, strb: 0x5400, ldr: 0x5800, ldrh: 0x5a00, ldrb: 0x5c00 };
      const byOffset: Record<string, [number, number]> = {
        str: [0x6000, 4],
        ldr: [0x6800, 4],
        strb: [0x7000, 1],
        ldrb: [0x7800, 1],
        strh: [0x8000, 2],
        ldrh: [0x8800, 2],
      };
      if (!(op in byOffset)) return bad(line);
      if (index !== null) return byIndex[op] | (index << 6) | (rb << 3) | rd;
      return byOffset[op][0] | (imm(offset, 5, byOffset[op][1], line) << 6) | (rb << 3) | rd;
    }
    const args = rest.split(',').map((a) => a.trim());
    const [a, b, c] = args;
    if (op === 'ldr' && b?.startsWith('=')) {
      const pool = pools.find((p) => p.at > pc)!;
      const offset = (pool.at + pool.constants.indexOf(b.slice(1)) * 4 - ((pc + 4) & ~3)) / 4;
      return offset < 256 ? 0x4800 | (reg(a, line) << 8) | offset : bad(line);
    }
    const isImm = args.at(-1)!.startsWith('#');
    switch (op) {
      case 'movs':
        return isImm ? 0x2000 | (reg(a, line) << 8) | imm(b, 8, 1, line) : (reg(b, line) << 3) | reg(a, line);
      case 'cmp':
        return isImm ? 0x2800 | (reg(a, line) << 8) | imm(b, 8, 1, line) : 0x4280 | (reg(b, line) << 3) | reg(a, line);
      case 'adds':
      case 'subs': {
        const sub = op === 'subs' ? 1 : 0;
        if (c === undefined) return (sub ? 0x3800 : 0x3000) | (reg(a, line) << 8) | imm(b, 8, 1, line);
        const third = isImm ? 0x0400 | (imm(c, 3, 1, line) << 6) : reg(c, line) << 6;
        return 0x1800 | (sub << 9) | third | (reg(b, line) << 3) | reg(a, line);
      }
      case 'lsls':
      case 'lsrs':
        if (c === undefined) return (op === 'lsrs' ? 0x40c0 : 0x4080) | (reg(b, line) << 3) | reg(a, line);
        return (op === 'lsrs' ? 0x0800 : 0) | (imm(c, 5, 1, line) << 6) | (reg(b, line) << 3) | reg(a, line);
      case 'muls':
        return 0x4340 | (reg(b, line) << 3) | reg(a, line);
      case 'orrs':
        return 0x4300 | (reg(b, line) << 3) | reg(a, line);
      case 'ands':
        return 0x4000 | (reg(b, line) << 3) | reg(a, line);
      case 'eors':
        return 0x4040 | (reg(b, line) << 3) | reg(a, line);
      case 'bics':
        return 0x4380 | (reg(b, line) << 3) | reg(a, line);
      case 'tst':
        return 0x4200 | (reg(b, line) << 3) | reg(a, line);
      case 'sub':
      case 'add':
        if (op === 'add' && b === 'sp') return 0xa800 | (reg(a, line) << 8) | imm(c, 8, 4, line);
        return a === 'sp' ? 0xb000 | (op === 'sub' ? 0x80 : 0) | imm(b, 7, 4, line) : bad(line);
      case 'bx':
        return 0x4700 | (reg(a, line, 15) << 3);
      case 'blx':
        return 0x4780 | (reg(a, line, 15) << 3);
      case 'b':
        return 0xe000 | jump(a, 11, pc, line);
      default: {
        const condition = CONDITIONS.indexOf(op);
        return condition < 0 ? bad(line) : 0xd000 | (condition << 8) | jump(a, 8, pc, line);
      }
    }
  };

  let done = 0;
  for (const line of lines) {
    if (line === POOL) {
      if (out.length % 2) out.push(0x46c0); // nop: las constantes van en múltiplos de 4
      for (const constant of pools[done++].constants) {
        const v = value(constant, `ldr =${constant}`);
        out.push(v & 0xffff, v >>> 16);
      }
    } else if (line.startsWith('bl ')) {
      const offset = jump(line.slice(3).trim(), 22, origin + out.length * 2, line);
      out.push(0xf000 | (offset >> 11), 0xf800 | (offset & 0x7ff));
    } else if (!line.endsWith(':')) out.push(encode(line, origin + out.length * 2));
  }
  return { bytes: new Uint8Array(Uint16Array.from(out).buffer), labels };
}

/** `bl`: llama a `to` desde `at`. */
export function callTo(at: number, to: number): Uint8Array {
  const offset = (to - (at + 4)) >> 1;
  return new Uint8Array(Uint16Array.of(0xf000 | ((offset >> 11) & 0x7ff), 0xf800 | (offset & 0x7ff)).buffer);
}
