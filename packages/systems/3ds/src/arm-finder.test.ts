import { MemoryView } from '@ss-link/core';
import { describe, expect, test } from 'vitest';
import { assemble, callTo } from './arm-asm';
import { ArmFinder, fingerprint } from './arm-finder';

const BASE = 0x006a5180; // donde va el código de una pieza: no es múltiplo de una página
const SIZE = 0x200;

function finder(...pieces: { at: number; bytes: Uint8Array }[]) {
  const raw = new Uint8Array(SIZE);
  for (const { at, bytes } of pieces) raw.set(bytes, at - BASE);
  return new ArmFinder(new MemoryView({ name: 'main', base: BASE, size: SIZE }, raw));
}
const code = (at: number, source: string, symbols = {}) => ({ at, bytes: assemble(source, at, symbols).bytes });
const FUNC = 'push {r4, lr}\nmov r4, r0\nbl other\nadd r0, r4, #1\npop {r4, pc}';
const PRINT = fingerprint('e92d4010 e1a04000 eb...... e2840001');

describe('la huella', () => {
  test('`.` deja libre media cifra: una instrucción entera o solo a dónde salta', () => {
    expect(fingerprint('e92d4010 eb...... ........')).toEqual([
      { mask: 0xffffffff, value: 0xe92d4010 },
      { mask: 0xff000000, value: 0xeb000000 },
      { mask: 0, value: 0 },
    ]);
  });

  test('mal escrita, o sin nada fijo, falla', () => {
    for (const bad of ['b510', 'e92d401g', '', '........']) expect(() => fingerprint(bad)).toThrow(/huella/);
  });
});

describe('ArmFinder.only', () => {
  const at = BASE + 0x40;

  test('la encuentra vaya a donde vaya su salto', () => {
    for (const other of [BASE, BASE + 0x100]) expect(finder(code(at, FUNC, { other })).only(PRINT)).toBe(at);
  });

  test('null si no aparece, si aparece dos veces o si la corta el final', () => {
    expect(finder().only(PRINT)).toBeNull();
    const twice = finder(code(at, FUNC, { other: BASE }), code(at + 0x40, FUNC, { other: BASE }));
    expect(twice.only(PRINT)).toBeNull();
    expect(twice.only(PRINT, (a) => a > at)).toBe(at + 0x40);
    expect(finder({ at: BASE + SIZE - 4, bytes: Uint8Array.of(0x10, 0x40, 0x2d, 0xe9) }).only(PRINT)).toBeNull();
  });

  test('vale si empieza por instrucciones libres, y con una copia que no está alineada', () => {
    expect(finder(code(at, FUNC, { other: BASE })).only(fingerprint('........ e1a04000'))).toBe(at);
    const raw = new Uint8Array(SIZE + 1);
    raw.set(code(at, FUNC, { other: BASE }).bytes, at - BASE + 1);
    expect(new ArmFinder(new MemoryView({ name: 'main', base: BASE, size: SIZE }, raw.subarray(1))).only(PRINT)).toBe(at);
  });
});

describe('los saltos y las constantes', () => {
  test('callAt: a dónde van `bl` y `b`, con condición o sin ella', () => {
    const f = finder(code(BASE + 0x40, 'bl f\nblne f\nb f\nbx lr\nbl g', { f: BASE + 0x100, g: BASE }));
    expect([0, 4, 8, 12, 16].map((o) => f.callAt(BASE + 0x40 + o))).toEqual([BASE + 0x100, BASE + 0x100, BASE + 0x100, null, BASE]);
    expect(f.callAt(BASE + SIZE)).toBeNull();
  });

  test('callAt: si pasa por un salto indirecto, como los de una pieza al programa, da el destino', () => {
    const f = finder(code(BASE + 0x40, 'bl out', { out: BASE + 0x80 }), {
      at: BASE + 0x80,
      bytes: new Uint8Array(Uint32Array.of(0xe51ff004, 0x0015f860).buffer),
    });
    expect(f.callAt(BASE + 0x40)).toBe(0x0015f860);
    expect(f.linkAt(BASE + 0x40)).toBe(BASE + 0x84);
  });

  test('linkAt: null si el salto va derecho, o si ahí no hay uno', () => {
    const f = finder(code(BASE + 0x40, 'bl f\nbx lr', { f: BASE + 0x100 }));
    expect([0, 4].map((o) => f.linkAt(BASE + 0x40 + o))).toEqual([null, null]);
  });

  test('literalAt y constantAt: la constante que lee un `ldr`, delante o detrás', () => {
    const f = finder(code(BASE + 0x40, 'ldr r0, =0x005e9e90\nbx lr'), { at: BASE + 0x80, bytes: new Uint8Array(Uint32Array.of(7, 0xe51f100c).buffer) });
    expect([f.literalAt(BASE + 0x40), f.constantAt(BASE + 0x40)]).toEqual([BASE + 0x48, 0x005e9e90]);
    expect([f.literalAt(BASE + 0x84), f.constantAt(BASE + 0x84)]).toEqual([BASE + 0x80, 7]);
    expect([f.literalAt(BASE + 0x44), f.constantAt(BASE + 0x44)]).toEqual([null, null]);
  });

  test('una constante fuera de lo leído es null', () => {
    const f = finder({ at: BASE + SIZE - 4, bytes: new Uint8Array(Uint32Array.of(0xe59f0010).buffer) }, { at: BASE, bytes: callTo(BASE, BASE + 8) });
    expect(f.constantAt(BASE + SIZE - 4)).toBeNull();
  });
});
