// Intérprete mínimo de ARM para comprobar en los tests el código que se mete en un juego de 3DS. Solo entiende las
// instrucciones que usa ese código, y falla con las demás y con lo que rompería el juego.

export interface Cpu {
  r: Uint32Array;
  load32(address: number): number;
  store32(address: number, value: number): void;
  /** Funciones del juego a las que se llama: al saltar a su dirección, se ejecuta esto y se vuelve. Lo que devuelve va a r0. `s`: los números con decimales. */
  calls: Map<number, (r: Uint32Array, s: Float32Array) => number | void>;
}

const STOP = 0xfffffffc;
const [IP, SP, LR, PC] = [12, 13, 14, 15];
/** Los registros que una función tiene que dejar como estaban. */
const SAVED = [4, 5, 6, 7, 8, 9, 10, 11];

/**
 * Ejecuta la función que empieza en `start` hasta que vuelve a quien la llamó. `free`: los registros de r4 a r11 que
 * puede dejar cambiados a propósito (un enganche dentro de una función del juego que los espera así).
 */
export function runArm(cpu: Cpu, start: number, { maxSteps = 1000, free = [] }: { maxSteps?: number; free?: readonly number[] } = {}): void {
  const { r } = cpu;
  const s = new Float32Array(32);
  const entry = r.slice();
  let [n, z, c, v] = [false, false, false, false];
  r[LR] = STOP;
  let pc = start;

  const holds = (condition: number): boolean => {
    if (condition === 14) return true;
    const base = [z, c, n, v, c && !z, n === v, !z && n === v][condition >> 1];
    return condition & 1 ? !base : base;
  };
  const reg = (i: number) => (i === PC ? (pc + 8) >>> 0 : r[i]);
  const aligned = (a: number, size: number) => {
    if (a % size !== 0) throw new Error(`acceso a 0x${a.toString(16)}, que no es múltiplo de ${size}`);
    return a;
  };
  const load = (a: number, size: number) =>
    ((cpu.load32((aligned(a, size) & ~3) >>> 0) >>> ((a & 3) * 8)) & (size === 4 ? 0xffffffff : size === 2 ? 0xffff : 0xff)) >>> 0;
  const store = (a: number, size: number, value: number) => {
    if (size === 4) return cpu.store32(aligned(a, 4), value >>> 0);
    const [word, shift, mask] = [(aligned(a, size) & ~3) >>> 0, (a & 3) * 8, size === 2 ? 0xffff : 0xff];
    cpu.store32(word, ((cpu.load32(word) & ~(mask << shift)) | ((value & mask) << shift)) >>> 0);
  };

  for (let steps = 0; pc !== STOP; steps++) {
    if (steps > maxSteps) throw new Error('el código no termina');
    const game = cpu.calls.get(pc);
    if (game) {
      if (r[SP] % 8 !== 0) throw new Error('la pila no está alineada a 8 al llamar a una función');
      const back = r[LR];
      r[0] = game(r, s) ?? 0xdeadbeef;
      [r[1], r[2], r[3], r[IP], r[LR]] = [0xbad00001, 0xbad00002, 0xbad00003, 0xbad0000c, 0xbad0000e]; // puede dejar cualquier cosa
      s.fill(NaN, 0, 16);
      pc = back;
      continue;
    }
    const w = cpu.load32(aligned(pc, 4)) >>> 0;
    const unknown = () => new Error(`instrucción ARM no soportada: 0x${w.toString(16)} en 0x${pc.toString(16)}`);
    if (w >>> 28 === 15) throw unknown();
    if (!holds(w >>> 28)) {
      pc += 4;
      continue;
    }
    let next = pc + 4;
    const [rn, rd, rs, rm] = [(w >>> 16) & 15, (w >>> 12) & 15, (w >>> 8) & 15, w & 15];
    const set = (i: number, value: number) => (i === PC ? (next = value >>> 0) : (r[i] = value));
    /** Un registro desplazado un número fijo, y el bit que sale. */
    const shifted = (): [value: number, carry: boolean] => {
      const [value, by, type] = [reg(rm), (w >>> 7) & 31, (w >>> 5) & 3];
      if (w & 0x10 || type === 3 || (by === 0 && type !== 0)) throw unknown();
      if (by === 0) return [value, c];
      if (type === 0) return [(value << by) >>> 0, ((value >>> (32 - by)) & 1) === 1];
      return [(type === 1 ? value >>> by : value >> by) >>> 0, ((value >>> (by - 1)) & 1) === 1];
    };
    const list = () => Array.from({ length: 16 }, (_, i) => i).filter((i) => w & (1 << i));

    if ((w & 0x0ffffff0) >>> 0 === 0x012fff10) next = r[rm]; // bx
    else if ((w & 0x0ffffff0) >>> 0 === 0x012fff30) [r[LR], next] = [next, r[rm]]; // blx
    else if ((w & 0x0fffffff) === 0x0320f000) void 0; // nop
    else if ((w & 0x0fe000f0) === 0x00000090) {
      r[rn] = Math.imul(r[rm], r[rs]); // mul
      if (w & (1 << 20)) [n, z] = [r[rn] >>> 31 === 1, r[rn] === 0];
    } else if ((w & 0x0e000000) === 0x0a000000) {
      if (w & (1 << 24)) r[LR] = next;
      next = (pc + 8 + ((w << 8) >> 6)) >>> 0;
    } else if ((w & 0x0fff0000) === 0x092d0000) {
      const which = list(); // push
      const top = r[SP] - which.length * 4;
      which.forEach((i, k) => store(top + k * 4, 4, r[i]));
      r[SP] = top;
    } else if ((w & 0x0fff0000) === 0x08bd0000) {
      const which = list(); // pop
      const from = r[SP];
      r[SP] += which.length * 4;
      which.forEach((i, k) => set(i, load(from + k * 4, 4)));
    } else if ((w & 0x0d200000) === 0x05000000 || (w & 0x0f2000f0) === 0x010000b0) {
      // ldr, str y las de byte y media palabra; siempre con el desplazamiento por delante y sin cambiar la base
      const half = (w & 0x0c000000) === 0;
      const offset = half ? (w & (1 << 22) ? (rs << 4) | rm : r[rm]) : w & (1 << 25) ? shifted()[0] : w & 0xfff;
      const at = (reg(rn) + (w & (1 << 23) ? offset : -offset)) >>> 0;
      const size = half ? 2 : w & (1 << 22) ? 1 : 4;
      if (w & (1 << 20)) set(rd, load(at, size));
      else store(at, size, reg(rd));
    } else if ((w & 0x0f300f00) === 0x0d100a00) {
      const offset = (w & 0xff) * 4; // vldr
      const at = (reg(rn) + (w & (1 << 23) ? offset : -offset)) >>> 0;
      s[(rd << 1) | ((w >>> 22) & 1)] = new Float32Array(Uint32Array.of(load(at, 4)).buffer)[0];
    } else if ((w & 0x0c000000) === 0) {
      const turn = rs * 2;
      const [b, out] =
        w & (1 << 25)
          ? [(turn ? ((w & 0xff) >>> turn) | ((w & 0xff) << (32 - turn)) : w & 0xff) >>> 0, turn ? !!(((w & 0xff) >>> (turn - 1)) & 1) : c]
          : shifted();
      const a = reg(rn);
      const flags = !!(w & (1 << 20));
      const plus = (x: number, y: number) => {
        const sum = (x + y) >>> 0;
        return { value: sum, c: x + y > 0xffffffff, v: ((x ^ sum) & (y ^ sum)) >>> 31 === 1 };
      };
      const minus = (x: number, y: number) => {
        const rest = (x - y) >>> 0;
        return { value: rest, c: x >= y, v: ((x ^ y) & (x ^ rest)) >>> 31 === 1 };
      };
      const logic = (value: number) => ({ value: value >>> 0, c: out, v });
      const op = (w >>> 21) & 15;
      const compares = op >= 8 && op <= 11;
      if (compares && !flags) throw unknown();
      const result = [
        () => logic(a & b),
        () => logic(a ^ b),
        () => minus(a, b),
        () => minus(b, a),
        () => plus(a, b),
        null,
        null,
        null,
        () => logic(a & b),
        null,
        () => minus(a, b),
        () => plus(a, b),
        () => logic(a | b),
        () => logic(b),
        () => logic(a & ~b),
        () => logic(~b),
      ][op]?.();
      if (!result) throw unknown();
      if (flags) [n, z, c, v] = [result.value >>> 31 === 1, result.value === 0, result.c, result.v];
      if (!compares) set(rd, result.value);
    } else throw unknown();
    pc = next;
  }
  if (r[SP] !== entry[SP] || SAVED.some((i) => !free.includes(i) && r[i] !== entry[i])) throw new Error('no ha dejado la pila o los registros como estaban');
}
