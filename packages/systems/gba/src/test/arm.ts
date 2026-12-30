// Intérprete mínimo de ARM (ARMv4T, modo ARM) para comprobar en los tests el código que se mete en el juego. Solo entiende
// las instrucciones que usa ese código: con cualquier otra, falla. El de `systems/nds` es de otras instrucciones.

export interface Cpu {
  r: Uint32Array;
  /** Lee y escribe `size` bytes de memoria (1, 2 o 4). */
  load(address: number, size: number): number;
  store(address: number, value: number, size: number): void;
  /** Funciones del juego: al saltar a su dirección se ejecuta esto y se vuelve a quien llamó. */
  calls: Map<number, () => void>;
}

const STOP = 0xfffffffc;
const PC = 15;
const LR = 14;
const SP = 13;

/** Ejecuta desde `start` hasta volver a quien llamó. */
export function runArm(cpu: Cpu, start: number): void {
  const { r } = cpu;
  let [n, z, c] = [false, false, false];
  r[LR] = STOP;
  let pc = start;

  const holds = (cond: number): boolean => {
    if (cond === 14) return true;
    // Sin desbordamientos con signo, que este código no tiene.
    const base = [z, c, n, false, c && !z, !n, !z && !n][cond >> 1];
    return cond & 1 ? !base : base;
  };
  const reg = (i: number) => (i === PC ? (pc + 8) >>> 0 : r[i]);
  const operand = (w: number): number => {
    if (w & (1 << 25)) {
      const rot = ((w >> 8) & 15) * 2;
      const imm = w & 0xff;
      return (rot ? (imm >>> rot) | (imm << (32 - rot)) : imm) >>> 0;
    }
    const by = (w >> 7) & 31;
    const v = reg(w & 15);
    if (w & 0x10 || (w >> 5) & 2 || (!by && (w >> 5) & 3)) throw new Error(`desplazamiento no soportado en ${pc.toString(16)}`);
    return ((w >> 5) & 1 ? v >>> by : v << by) >>> 0;
  };
  const listOf = (w: number) => Array.from({ length: 16 }, (_, i) => i).filter((i) => w & (1 << i));

  for (let steps = 0; pc !== STOP; steps++) {
    if (steps > 100_000) throw new Error('el código no termina');
    const call = cpu.calls.get(pc);
    if (call) {
      call();
      pc = r[LR];
      continue;
    }
    const w = cpu.load(pc, 4) >>> 0;
    let next = pc + 4;
    if (holds(w >>> 28)) {
      const rd = (w >> 12) & 15;
      const rn = (w >> 16) & 15;
      const by = (w & (1 << 23) ? 1 : -1) * (w & 0xfff);
      if ((w & 0x0ffffff0) === 0x012fff10) next = r[w & 15];
      else if ((w & 0x0f000000) === 0x0a000000) next = pc + 8 + ((w << 8) >> 6);
      else if ((w & 0x0fffffff) === 0x0f060000) {
        [r[0], r[1]] = [Math.floor(r[0] / r[1]), r[0] % r[1]];
        r[3] = r[0]; // la división de la consola estropea también r1 y r3
      } else if ((w & 0x0fe000f0) === 0x00000090) r[rn] = Math.imul(r[w & 15], r[(w >> 8) & 15]);
      else if ((w & 0x0f7000f0) === 0x014000b0) cpu.store((reg(rn) + (((w >> 4) & 0xf0) | (w & 15))) >>> 0, r[rd], 2);
      else if ((w & 0x0c000000) === 0x04000000) {
        const size = w & (1 << 22) ? 1 : 4;
        const before = w & (1 << 24) ? by : 0;
        const at = (reg(rn) + before) >>> 0;
        if (w & (1 << 20)) r[rd] = cpu.load(at, size);
        else cpu.store(at, r[rd], size);
        if (!before && by) r[rn] += by;
        else if (w & (1 << 21)) r[rn] = at;
      } else if ((w & 0x0fff0000) === 0x092d0000) {
        const list = listOf(w);
        r[SP] -= list.length * 4;
        list.forEach((i, k) => cpu.store(r[SP] + k * 4, r[i], 4));
      } else if ((w & 0x0fff0000) === 0x08bd0000) {
        const list = listOf(w);
        list.forEach((i, k) => (r[i] = cpu.load(r[SP] + k * 4, 4)));
        r[SP] += list.length * 4;
      } else if ((w & 0x0c000000) === 0) {
        const [a, b] = [reg(rn), operand(w)];
        const op = (w >> 21) & 15;
        const sub = (x: number, y: number) => ({ v: (x - y) >>> 0, carry: x >= y });
        const out = {
          0: undefined,
          2: sub(a, b),
          3: sub(b, a),
          4: { v: (a + b) >>> 0, carry: a + b > 0xffffffff },
          8: { v: (a & b) >>> 0, carry: c },
          10: sub(a, b),
          13: { v: b, carry: c },
          14: { v: (a & ~b) >>> 0, carry: c },
        }[op];
        if (!out) throw new Error(`operación ${op} no soportada en ${pc.toString(16)}`);
        if (op !== 8 && op !== 10) r[rd] = out.v;
        if (w & (1 << 20)) [n, z, c] = [out.v >>> 31 === 1, out.v === 0, out.carry];
      } else throw new Error(`instrucción ${w.toString(16)} no soportada en ${pc.toString(16)}`);
    }
    pc = next >>> 0;
  }
}
