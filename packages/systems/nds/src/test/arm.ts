// Intérprete mínimo de ARM (ARMv4, modo ARM) para comprobar en los tests el código que se mete en el juego. Solo
// entiende las instrucciones que usa ese código: con cualquier otra, falla.

export interface Cpu {
  r: Uint32Array;
  /** Lee y escribe palabras de memoria. */
  load(address: number): number;
  store(address: number, value: number): void;
  /** Funciones del juego a las que se llama: al saltar a su dirección, se ejecuta esto y se vuelve. */
  calls: Map<number, (r: Uint32Array) => void>;
}

const STOP = 0xfffffffc;

/** Ejecuta desde `start` hasta volver a quien llamó, o hasta saltar (sin volver) a una función de `calls`. */
export function runArm(cpu: Cpu, start: number): void {
  const { r } = cpu;
  let [n, z, c] = [false, false, false];
  r[14] = STOP;
  let pc = start;

  const holds = (cond: number): boolean => {
    const base = [z, c, n, false, c && !z, !n === !false, !z && !n, true][cond >> 1];
    return cond === 14 ? true : cond & 1 ? !base : base;
  };
  const reg = (i: number) => (i === 15 ? (pc + 8) >>> 0 : r[i]);
  const shifted = (w: number): { value: number; carry: boolean } => {
    if (w & (1 << 25)) {
      const rot = ((w >> 8) & 15) * 2;
      const imm = w & 0xff;
      return { value: (rot ? (imm >>> rot) | (imm << (32 - rot)) : imm) >>> 0, carry: c };
    }
    const type = (w >> 5) & 3;
    const by = w & 0x10 ? r[(w >> 8) & 15] & 0xff : (w >> 7) & 31;
    const v = reg(w & 15);
    if (by === 0) {
      if (type === 0 || w & 0x10) return { value: v, carry: c };
      throw new Error('desplazamiento especial no soportado');
    }
    if (type === 0) return { value: by > 31 ? 0 : (v << by) >>> 0, carry: by <= 32 && ((v >>> (32 - by)) & 1) === 1 };
    if (type === 1) return { value: by > 31 ? 0 : v >>> by, carry: by <= 32 && ((v >>> (by - 1)) & 1) === 1 };
    throw new Error('desplazamiento no soportado');
  };

  // Los accesos de menos de una palabra, a partir de palabras enteras (la consola es little-endian).
  const part = (a: number, bits: number) => ({ at: (a & ~3) >>> 0, shift: (a & 3) * 8, mask: bits === 8 ? 0xff : 0xffff });
  const loadPart = (a: number, bits: number) => {
    const p = part(a, bits);
    return (cpu.load(p.at) >>> p.shift) & p.mask;
  };
  const storePart = (a: number, v: number, bits: number) => {
    const p = part(a, bits);
    cpu.store(p.at, ((cpu.load(p.at) & ~(p.mask << p.shift)) | ((v & p.mask) << p.shift)) >>> 0);
  };
  const offset = (w: number) => (w & (1 << 23) ? w & 0xfff : -(w & 0xfff));

  for (let steps = 0; pc !== STOP; steps++) {
    if (steps > 100_000) throw new Error('el código no termina');
    const call = cpu.calls.get(pc);
    if (call) {
      call(r);
      pc = r[14];
      continue;
    }
    const w = cpu.load(pc) >>> 0;
    let next = pc + 4;
    if (holds(w >>> 28)) {
      const rd = (w >> 12) & 15;
      const rn = (w >> 16) & 15;
      if ((w & 0x0ffffff0) === 0x012fff10) next = r[w & 15];
      else if ((w & 0x0e000000) === 0x0a000000) {
        if (w & (1 << 24)) r[14] = next;
        next = pc + 8 + ((w << 8) >> 6);
      } else if ((w & 0x0fe000f0) === 0x00000090) r[rn] = Math.imul(r[w & 15], r[(w >> 8) & 15]);
      else if ((w & 0x0fe000f0) === 0x00800090) {
        const product = BigInt(r[w & 15]) * BigInt(r[(w >> 8) & 15]);
        r[rd] = Number(product & 0xffffffffn);
        r[rn] = Number(product >> 32n);
      } else if ((w & 0x0e500000) === 0x04100000) r[rd] = cpu.load((reg(rn) + offset(w)) >>> 0);
      else if ((w & 0x0e500000) === 0x04000000) cpu.store((reg(rn) + offset(w)) >>> 0, r[rd]);
      else if ((w & 0x0e500000) === 0x04500000) r[rd] = loadPart((reg(rn) + offset(w)) >>> 0, 8);
      else if ((w & 0x0e500000) === 0x04400000) storePart((reg(rn) + offset(w)) >>> 0, r[rd], 8);
      else if ((w & 0x0e5000f0) === 0x004000b0) storePart((reg(rn) + (((w >> 4) & 0xf0) | (w & 15))) >>> 0, r[rd], 16);
      else if ((w & 0x0e5000f0) === 0x005000b0) r[rd] = loadPart((reg(rn) + (((w >> 4) & 0xf0) | (w & 15))) >>> 0, 16);
      else if ((w & 0x0fff0000) === 0x092d0000) {
        const list = [...Array(16).keys()].filter((i) => w & (1 << i));
        r[13] -= list.length * 4;
        list.forEach((i, k) => cpu.store((r[13] + k * 4) >>> 0, r[i]));
      } else if ((w & 0x0fff0000) === 0x088d0000) {
        const list = [...Array(16).keys()].filter((i) => w & (1 << i));
        list.forEach((i, k) => cpu.store((r[13] + k * 4) >>> 0, r[i]));
      } else if ((w & 0x0fff0000) === 0x08bd0000) {
        const list = [...Array(16).keys()].filter((i) => w & (1 << i));
        list.forEach((i, k) => (r[i] = cpu.load((r[13] + k * 4) >>> 0)));
        r[13] += list.length * 4;
      } else if ((w & 0x0c000000) === 0) {
        const { value: b, carry } = shifted(w);
        const a = reg(rn);
        const op = (w >> 21) & 15;
        const sub = (x: number, y: number) => ({ v: (x - y) >>> 0, c: x >= y });
        const add = (x: number, y: number) => ({ v: (x + y) >>> 0, c: x + y > 0xffffffff });
        const out = {
          0: { v: (a & b) >>> 0, c: carry },
          2: sub(a, b),
          3: sub(b, a),
          4: add(a, b),
          10: sub(a, b),
          12: { v: (a | b) >>> 0, c: carry },
          13: { v: b, c: carry },
          14: { v: (a & ~b) >>> 0, c: carry },
        }[op];
        if (!out) throw new Error(`operación ${op} no soportada en ${pc.toString(16)}`);
        if (op !== 10) r[rd] = out.v;
        if (w & (1 << 20)) [n, z, c] = [out.v >>> 31 === 1, out.v === 0, out.c];
      } else throw new Error(`instrucción ${w.toString(16)} no soportada en ${pc.toString(16)}`);
    }
    pc = next >>> 0;
  }
}
