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

/** Ejecuta la función que empieza en `start` hasta que vuelve a quien la llamó. */
export function runThumb(cpu: Cpu, start: number): void {
  const { r } = cpu;
  const entry = { sp: r[SP], saved: [4, 5, 6, 7].map((i) => r[i]) };
  let z = false;
  r[LR] = STOP | 1;
  let pc = start & ~1;
  for (let steps = 0; pc !== STOP; steps++) {
    if (steps > 500) throw new Error('el código no termina');
    const w = cpu.load16(pc);
    let next = pc + 2;
    const [d, s, imm5] = [w & 7, (w >> 3) & 7, (w >> 6) & 31];
    const set = (i: number, v: number) => {
      r[i] = v;
      z = r[i] === 0;
    };
    if (w === 0xb5f0) {
      r[SP] -= 20;
      [4, 5, 6, 7, LR].forEach((i, n) => cpu.store32(r[SP] + n * 4, r[i]));
    } else if (w === 0xbdf0) {
      [4, 5, 6, 7].forEach((i, n) => (r[i] = cpu.load32(r[SP] + n * 4)));
      next = (cpu.load32(r[SP] + 16) & ~1) >>> 0;
      r[SP] += 20;
    } else if (w >> 8 === 0xb0) r[SP] += (w & 0x7f) * 4 * (w & 0x80 ? -1 : 1);
    else if (w >> 9 === 0b0001110) set(d, r[s] + (imm5 & 7)); // adds rd, rs, #imm3
    else if (w >> 11 === 0b01001) r[(w >> 8) & 7] = cpu.load32(((pc + 4) & ~3) + (w & 0xff) * 4); // ldr rd, [pc, …]
    else if (w >> 11 === 0b00101) z = r[(w >> 8) & 7] === (w & 0xff); // cmp rd, #imm
    else if (w >> 6 === 0b0100001010) z = r[d] === r[s]; // cmp rd, rs
    else if (w >> 6 === 0b0100001100) set(d, r[d] | r[s]); // orrs rd, rs
    else if (w >> 11 === 0b01101) r[d] = cpu.load32(r[s] + imm5 * 4); // ldr rd, [rs, …]
    else if (w >> 11 === 0b01100) cpu.store32(r[s] + imm5 * 4, r[d]); // str rd, [rs, …]
    else if (w >> 11 === 0b10010) cpu.store32(r[SP] + (w & 0xff) * 4, r[(w >> 8) & 7]); // str rd, [sp, …]
    else if (w >> 8 === 0xd0 || w >> 8 === 0xd1) {
      if (z === (w >> 8 === 0xd0)) next = pc + 4 + ((w << 24) >> 24) * 2;
    } else if ((w & 0xff87) === 0x4780) {
      const target = r[(w >> 3) & 15];
      const call = cpu.calls.get(target & ~1);
      if (!call || !(target & 1)) throw new Error(`salto a 0x${target.toString(16)}, que no es una función Thumb conocida`);
      if (r[SP] % 8 !== 0) throw new Error('la pila no está alineada a 8 al llamar a una función');
      const result = call(r);
      r[0] = result ?? 0xdeadbeef;
      [r[1], r[2], r[3]] = [0xbad00001, 0xbad00002, 0xbad00003]; // una función puede dejar cualquier cosa en ellos
    } else throw new Error(`instrucción Thumb no soportada: 0x${w.toString(16)} en 0x${pc.toString(16)}`);
    pc = next;
  }
  if (r[SP] !== entry.sp || entry.saved.some((v, n) => r[4 + n] !== v)) throw new Error('no ha dejado la pila o los registros como estaban');
}
