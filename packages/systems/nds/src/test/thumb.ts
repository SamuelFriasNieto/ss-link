// Intérprete mínimo de Thumb para comprobar en los tests el código que se mete en el juego. Solo entiende las
// instrucciones que usa ese código: con cualquier otra, falla.

export interface Cpu {
  r: Uint32Array;
  load16(address: number): number;
  load32(address: number): number;
  store32(address: number, value: number): void;
  /** Funciones del juego a las que se llama: al saltar a su dirección, se ejecuta esto y se vuelve. Lo que devuelve va a r0. */
  calls: Map<number, (r: Uint32Array) => number | void>;
}

const STOP = 0xfffffffe;
const [SP, LR] = [13, 14];

/**
 * Ejecuta la función que empieza en `start` hasta que vuelve a quien la llamó. `free`: los registros de r4 a r7 que puede
 * dejar cambiados a propósito (un enganche dentro de una función del juego que los espera así).
 */
export function runThumb(cpu: Cpu, start: number, maxSteps = 500, free: readonly number[] = []): void {
  const { r } = cpu;
  const entry = { sp: r[SP], saved: [4, 5, 6, 7].map((i) => r[i]) };
  let [n, z, c, v] = [false, false, false, false];
  r[LR] = STOP | 1;
  let pc = start & ~1;

  const aligned = (a: number, size: number) => {
    if (a % size !== 0) throw new Error(`acceso a 0x${a.toString(16)}, que no es múltiplo de ${size}`);
    return a;
  };
  const load = (a: number, size: number) => (cpu.load32(aligned(a, size) & ~3) >>> ((a & 3) * 8)) & (size === 4 ? 0xffffffff : size === 2 ? 0xffff : 0xff);
  const store = (a: number, size: number, value: number) => {
    if (size === 4) return cpu.store32(aligned(a, 4), value >>> 0);
    const [shift, mask] = [(aligned(a, size) & 3) * 8, size === 2 ? 0xffff : 0xff];
    cpu.store32((a & ~3) >>> 0, ((cpu.load32((a & ~3) >>> 0) & ~(mask << shift)) | ((value & mask) << shift)) >>> 0);
  };
  const set = (i: number, value: number) => {
    r[i] = value;
    [n, z] = [r[i] >> 31 !== 0, r[i] === 0];
  };
  const compare = (a: number, b: number): number => {
    const result = (a - b) >>> 0;
    [n, z, c, v] = [result >>> 31 === 1, result === 0, a >>> 0 >= b >>> 0, ((a ^ b) & (a ^ result)) >>> 31 === 1];
    return result;
  };
  const holds = (condition: number): boolean => {
    const base = [z, c, n, v, c && !z, n === v, !z && n === v][condition >> 1];
    return condition & 1 ? !base : base;
  };

  for (let steps = 0; pc !== STOP; steps++) {
    if (steps > maxSteps) throw new Error('el código no termina');
    const w = cpu.load16(pc);
    let next = pc + 2;
    const unknown = () => new Error(`instrucción Thumb no soportada: 0x${w.toString(16)} en 0x${pc.toString(16)}`);
    const [d, s, m, imm5, hi, imm8] = [w & 7, (w >> 3) & 7, (w >> 6) & 7, (w >> 6) & 31, (w >> 8) & 7, w & 0xff];
    const call = (target: number, back: number) => {
      const known = cpu.calls.get(target & ~1);
      if (!known) {
        if (!(target & 1)) throw new Error(`salto a 0x${target.toString(16)}, que no es Thumb`);
        r[LR] = back | 1;
        return (target & ~1) >>> 0;
      }
      if (!(target & 1)) throw new Error(`0x${target.toString(16)} no se llama como Thumb`);
      if (r[SP] % 8 !== 0) throw new Error('la pila no está alineada a 8 al llamar a una función');
      r[0] = known(r) ?? 0xdeadbeef;
      [r[1], r[2], r[3]] = [0xbad00001, 0xbad00002, 0xbad00003]; // una función puede dejar cualquier cosa en ellos
      return back;
    };
    /** Saltar a una función sin llamarla, con `bx` o sacando su dirección de la pila: quien vuelve es ella. */
    const jump = (target: number) => {
      const back = r[LR];
      const after = call(target, (back & ~1) >>> 0);
      r[LR] = back;
      return after;
    };
    switch (w >> 12) {
      case 0x0: {
        // lsls, lsrs rd, rs, #imm
        if (w >> 11 === 0) {
          if (imm5) c = ((r[s] >>> (32 - imm5)) & 1) === 1;
          set(d, r[s] << imm5);
        } else {
          if (!imm5) throw unknown();
          c = ((r[s] >>> (imm5 - 1)) & 1) === 1;
          set(d, r[s] >>> imm5);
        }
        break;
      }
      case 0x1: {
        // adds, subs de tres
        if (w >> 11 !== 0b00011) throw unknown();
        const b = w & 0x400 ? m : r[m];
        if (w & 0x200) set(d, compare(r[s], b));
        else {
          c = r[s] + (b >>> 0) > 0xffffffff;
          set(d, r[s] + b);
        }
        break;
      }
      case 0x2: // movs, cmp rd, #imm
        if (w & 0x800) compare(r[hi], imm8);
        else set(hi, imm8);
        break;
      case 0x3: // adds, subs rd, #imm
        if (w & 0x800) set(hi, compare(r[hi], imm8));
        else {
          c = r[hi] + imm8 > 0xffffffff;
          set(hi, r[hi] + imm8);
        }
        break;
      case 0x4:
        if (w & 0x800) r[hi] = cpu.load32(((pc + 4) & ~3) + imm8 * 4);
        else if (w >> 6 === 0b0100001010) compare(r[d], r[s]);
        else if (w >> 6 === 0b0100001000) [n, z] = [(r[d] & r[s]) >>> 31 === 1, (r[d] & r[s]) === 0];
        else if (w >> 6 === 0b0100000010 || w >> 6 === 0b0100000011) {
          // lsls, lsrs rd, rs: lo que dice el registro, que puede pasar de 31
          const by = r[s] & 0xff;
          const left = w >> 6 === 0b0100000010;
          if (by) c = by <= 32 && ((left ? r[d] >>> (32 - by) : r[d] >>> (by - 1)) & 1) === 1;
          set(d, by > 31 ? 0 : left ? r[d] << by : r[d] >>> by);
        } else if (w >> 6 === 0b0100001100) set(d, r[d] | r[s]);
        else if (w >> 6 === 0b0100000000) set(d, r[d] & r[s]);
        else if (w >> 6 === 0b0100000001) set(d, r[d] ^ r[s]);
        else if (w >> 6 === 0b0100001110) set(d, r[d] & ~r[s]);
        else if (w >> 6 === 0b0100001101) set(d, Math.imul(r[d], r[s]));
        else if ((w & 0xff87) === 0x4780) next = call(r[(w >> 3) & 15], pc + 2);
        else if (w === 0x4770) next = (r[LR] & ~1) >>> 0; // bx lr
        else if ((w & 0xff87) === 0x4700) next = jump(r[(w >> 3) & 15]);
        else if ((w & 0xff00) === 0x4600 && w !== 0x46c0) r[(w & 7) | ((w >> 4) & 8)] = r[(w >> 3) & 15]; // mov, también con los registros altos
        else if (w !== 0x46c0) throw unknown();
        break;
      case 0x5: {
        // con el desplazamiento en un registro
        const a = (r[s] + r[m]) >>> 0;
        const op = (w >> 9) & 7;
        if (op === 0) store(a, 4, r[d]);
        else if (op === 1) store(a, 2, r[d]);
        else if (op === 2) store(a, 1, r[d]);
        else if (op >= 4 && op <= 6) r[d] = load(a, [4, 2, 1][op - 4]);
        else throw unknown();
        break;
      }
      case 0x6:
      case 0x7:
      case 0x8: {
        const size = [4, 1, 2][(w >> 12) - 6];
        const a = r[s] + imm5 * size;
        if (w & 0x800) r[d] = load(a, size);
        else store(a, size, r[d]);
        break;
      }
      case 0x9:
        if (w & 0x800) r[hi] = cpu.load32(r[SP] + imm8 * 4);
        else cpu.store32(r[SP] + imm8 * 4, r[hi]);
        break;
      case 0xa: // add rd, sp, #imm
        if (!(w & 0x800)) throw unknown();
        r[hi] = r[SP] + imm8 * 4;
        break;
      case 0xb:
        if (w >> 8 === 0xb0) r[SP] += (w & 0x7f) * 4 * (w & 0x80 ? -1 : 1);
        else if ((w & 0xfe00) === 0xb400 || (w & 0xfe00) === 0xbc00) {
          // push y pop: los registros de la lista, de menor a mayor, y lr o pc
          const list = [0, 1, 2, 3, 4, 5, 6, 7].filter((i) => w & (1 << i));
          const extra = (w & 0x100) !== 0;
          if (w & 0x800) {
            list.forEach((i, k) => (r[i] = cpu.load32(r[SP] + k * 4)));
            const to = extra ? cpu.load32(r[SP] + list.length * 4) : 0;
            r[SP] += (list.length + (extra ? 1 : 0)) * 4;
            if (extra) next = cpu.calls.has(to & ~1) ? jump(to) : (to & ~1) >>> 0;
          } else {
            r[SP] -= (list.length + (extra ? 1 : 0)) * 4;
            list.forEach((i, k) => cpu.store32(r[SP] + k * 4, r[i]));
            if (extra) cpu.store32(r[SP] + list.length * 4, r[LR]);
          }
        } else throw unknown();
        break;
      case 0xd:
        if (((w >> 8) & 15) > 13) throw unknown();
        if (holds((w >> 8) & 15)) next = pc + 4 + ((w << 24) >> 24) * 2;
        break;
      case 0xe:
        if (w & 0x800) throw unknown();
        next = pc + 4 + ((w << 21) >> 21) * 2;
        break;
      case 0xf: {
        // bl, en dos mitades
        const low = cpu.load16(pc + 2);
        if (w & 0x800 || low >> 11 !== 0b11111) throw unknown();
        next = call((pc + 4 + (((w << 21) >> 21) << 12) + ((low & 0x7ff) << 1) + 1) >>> 0, pc + 4);
        break;
      }
      default:
        throw unknown();
    }
    pc = next;
  }
  if (r[SP] !== entry.sp || entry.saved.some((value, i) => !free.includes(4 + i) && r[4 + i] !== value))
    throw new Error('no ha dejado la pila o los registros como estaban');
}
