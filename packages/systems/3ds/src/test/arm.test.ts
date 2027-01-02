import { describe, expect, test } from 'vitest';
import { assemble } from '../arm-asm';
import { GappyMemory, runArm } from '../testing';

const [CODE, DATA, STACK] = [0x0053b000, 0x00661000, 0x0fff0000];
function run(source: string, args: number[] = [], calls: Record<number, (r: Uint32Array, s: Float32Array) => number | void> = {}, options = {}) {
  const memory = new GappyMemory();
  memory.put(DATA, new Uint8Array(0x100));
  memory.put(STACK - 0x100, new Uint8Array(0x100));
  memory.put(CODE, assemble(source, CODE, { data: DATA, game: 0x15f860 }).bytes);
  const r = new Uint32Array(16);
  args.forEach((v, i) => (r[i] = v));
  r[13] = STACK;
  runArm({ r, load32: memory.u32, store32: memory.w32, calls: new Map(Object.entries(calls).map(([a, f]) => [Number(a), f])) }, CODE, options);
  return { r0: r[0], memory };
}

describe('el intérprete de ARM', () => {
  test.each([
    ['add r0, r0, r1, lsl #2\nbx lr', [1, 3], 13],
    ['rsb r0, r0, #0\nbx lr', [1], 0xffffffff],
    ['mvn r0, #0\neor r0, r0, #1\nbic r0, r0, #0xf0\nbx lr', [], 0xffffff0e],
    ['asr r0, r0, #4\nbx lr', [0x80000000], 0xf8000000],
    ['lsr r0, r0, #4\nand r0, r0, #0xff\norr r0, r0, #1\nbx lr', [0xabc0], 0xbd],
    ['mul r0, r1, r0\nbx lr', [6, 7], 42],
  ])('%s', (source, args, expected) => {
    expect(run(source, args).r0).toBe(expected);
  });

  test.each([
    ['eq', [2, 2]],
    ['ne', [1, 2]],
    ['hs', [2, 1]],
    ['hs', [2, 2]],
    ['lo', [1, 2]],
    ['hi', [2, 1]],
    ['ls', [2, 2]],
    ['ge', [1, 0xffffffff]],
    ['lt', [0x80000000, 1]],
    ['gt', [1, 0x80000000]],
    ['le', [0xffffffff, 1]],
    ['mi', [1, 2]],
    ['pl', [2, 1]],
  ])('la condición %s se cumple con %j, y la contraria no', (condition, args) => {
    const other = { eq: 'ne', ne: 'eq', hs: 'lo', lo: 'hs', hi: 'ls', ls: 'hi', ge: 'lt', lt: 'ge', gt: 'le', le: 'gt', mi: 'pl', pl: 'mi' }[condition];
    expect(run(`cmp r0, r1\nmov r0, #0\nmov${condition} r0, #1\nmov${other} r0, #2\nbx lr`, args).r0).toBe(1);
  });

  test('lee y escribe palabras, medias palabras y bytes', () => {
    const { r0, memory } = run(
      'ldr r1, =data\nstr r0, [r1]\nldrb r2, [r1, #1]\nstrb r2, [r1, #4]\nldrh r3, [r1, #2]\nstrh r3, [r1, #6]\nmov r2, #4\nldr r0, [r1, r2]\nbx lr',
      [0x11223344],
    );
    expect([r0, memory.u32(DATA)]).toEqual([0x11220033, 0x11223344]);
  });

  test('le pasa al juego los números con decimales en los registros `s`', () => {
    const got: number[] = [];
    const game = (_r: Uint32Array, s: Float32Array) => void got.push(s[0], s[1]);
    const source = 'push {r4, lr}\nldr r2, =data\nstr r0, [r2]\nstr r1, [r2, #4]\nvldr s0, [r2, #4]\nvldr s1, [r2]\nbl game\npop {r4, pc}';
    run(source, [0x3fc00000, 0xc0000000], { 0x15f860: game });
    expect(got).toEqual([-2, 1.5]);
  });

  test('llama a una función del juego, que deja cualquier cosa en los registros que no guarda', () => {
    const got: number[][] = [];
    const game = (r: Uint32Array) => (got.push([r[0], r[1]]), 7);
    expect(run('push {r4, lr}\nmov r4, r1\nbl game\nadd r0, r0, r4\npop {r4, pc}', [1, 2], { 0x15f860: game }).r0).toBe(9);
    expect(run('push {r4, lr}\nldr r3, =game\nblx r3\nmov r0, r1\npop {r4, pc}', [], { 0x15f860: game }).r0).toBe(0xbad00001);
    expect(run('b game', [3, 4], { 0x15f860: game }).r0).toBe(7); // vuelve ella
    expect(got).toEqual([
      [1, 2],
      [expect.any(Number), expect.any(Number)],
      [3, 4],
    ]);
  });

  test('falla con lo que rompería el juego', () => {
    const game = { 0x15f860: () => 0 };
    expect(() => run('push {r4, r5, lr}\nbl game\npop {r4, r5, pc}', [], game)).toThrow(/pila/);
    expect(() => run('mov r4, #1\nbx lr')).toThrow(/como estaban/);
    expect(() => run('mov r4, #1\nbx lr', [], {}, { free: [4] })).not.toThrow();
    expect(() => run('sub sp, sp, #8\nbx lr')).toThrow(/como estaban/);
    expect(() => run('ldr r0, [r0, #2]\nbx lr')).toThrow(/múltiplo/);
    expect(() => run('a:\nb a')).toThrow(/no termina/);
    expect(() => run('.pool')).toThrow(/no soportada|memoria/);
  });
});
