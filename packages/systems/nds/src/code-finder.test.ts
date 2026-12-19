import { MemoryView } from '@ss-link/core';
import { describe, expect, test } from 'vitest';
import { CodeFinder, fingerprint, inRam } from './code-finder';

const BASE = 0x02000000;

/** Una memoria de `size` bytes desde `BASE`, con medias palabras y palabras puestas donde se diga. */
function memory(size: number, halves: Record<number, number> = {}, words: Record<number, number> = {}): MemoryView {
  const raw = new Uint8Array(size);
  const dv = new DataView(raw.buffer);
  for (const [at, h] of Object.entries(halves)) dv.setUint16(Number(at) - BASE, h, true);
  for (const [at, w] of Object.entries(words)) dv.setUint32(Number(at) - BASE, w, true);
  return new MemoryView({ name: 'main', base: BASE, size }, raw);
}

describe('fingerprint', () => {
  test('lee las instrucciones en hexadecimal; `....` es la que cambia', () => {
    expect(fingerprint('b510 .... 4b03')).toEqual([0xb510, null, 0x4b03]);
  });
});

describe('inRam', () => {
  test('solo la memoria principal de la DS: 4 MiB desde 0x02000000', () => {
    expect(inRam(0x02000000)).toBe(true);
    expect(inRam(0x023fffff)).toBe(true);
    expect(inRam(0x02400000)).toBe(false);
    expect(inRam(0x01ffffff)).toBe(false);
  });
});

describe('CodeFinder.only', () => {
  const print = fingerprint('b510 .... 4b03');

  test('da la dirección de la huella si aparece una sola vez, aunque cambie la instrucción libre', () => {
    const view = memory(0x100, { 0x02000020: 0xb510, 0x02000022: 0x1234, 0x02000024: 0x4b03 });
    expect(new CodeFinder(view).only(print)).toBe(0x02000020);
  });

  test('null si no aparece o si aparece más de una vez', () => {
    expect(new CodeFinder(memory(0x100)).only(print)).toBeNull();
    const twice = memory(0x100, { 0x02000020: 0xb510, 0x02000024: 0x4b03, 0x02000040: 0xb510, 0x02000044: 0x4b03 });
    expect(new CodeFinder(twice).only(print)).toBeNull();
  });

  test('`where` descarta las que empiezan igual pero no son', () => {
    const twice = memory(0x100, { 0x02000020: 0xb510, 0x02000024: 0x4b03, 0x02000040: 0xb510, 0x02000044: 0x4b03 });
    expect(new CodeFinder(twice).only(print, (at) => at > 0x02000030)).toBe(0x02000040);
  });

  test('una huella que empieza por instrucciones libres se busca por la primera fija', () => {
    const view = memory(0x100, { 0x02000020: 0x1111, 0x02000022: 0xb510 });
    expect(new CodeFinder(view).only(fingerprint('.... b510'))).toBe(0x02000020);
  });

  test('una huella cortada por el final de la memoria no cuenta', () => {
    expect(new CodeFinder(memory(0x100, { 0x020000fe: 0xb510 })).only(print)).toBeNull();
  });

  test('vale con un trozo que no empieza en una dirección par del búfer', () => {
    const backing = new Uint8Array(0x101);
    backing.set([0x10, 0xb5, 0x00, 0x00, 0x03, 0x4b], 0x21);
    const view = new MemoryView({ name: 'main', base: BASE, size: 0x100 }, backing.subarray(1));
    expect(new CodeFinder(view).only(print)).toBe(0x02000020);
  });
});

describe('CodeFinder: saltos y constantes', () => {
  test('callAt: a qué función llama el `bl`, hacia delante y hacia atrás', () => {
    // bl desde 0x02000010 a 0x02000080: desplazamiento 0x6C → f000 f836.
    const view = memory(0x100, { 0x02000010: 0xf000, 0x02000012: 0xf836, 0x02000090: 0xf7ff, 0x02000092: 0xffb6 });
    const finder = new CodeFinder(view);
    expect(finder.callAt(0x02000010)).toBe(0x02000080);
    expect(finder.callAt(0x02000090)).toBe(0x02000000);
  });

  test('callAt: null si ahí no hay un `bl`', () => {
    expect(new CodeFinder(memory(0x100, { 0x02000010: 0xb510 })).callAt(0x02000010)).toBeNull();
  });

  test('literalAt y pointerAt: la constante del `ldr rX, [pc, …]`, y si señala a la memoria', () => {
    // ldr r0, [pc, #8] en 0x02000012: (0x02000016 & ~3) + 8 = 0x0200001C.
    const view = memory(0x100, { 0x02000012: 0x4802, 0x02000030: 0x4900 }, { 0x0200001c: 0x021d416c, 0x02000034: 0x12345678 });
    const finder = new CodeFinder(view);
    expect(finder.literalAt(0x02000012)).toBe(0x0200001c);
    expect(finder.pointerAt(0x02000012)).toBe(0x021d416c);
    expect(finder.pointerAt(0x02000030)).toBeNull();
    expect(finder.literalAt(0x02000010)).toBeNull();
    expect(finder.pointerAt(0x02000010)).toBeNull();
  });
});
