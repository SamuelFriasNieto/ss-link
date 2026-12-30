import { describe, expect, test } from 'vitest';
import { decode, encode } from '../../prototype-tauri/wire';

const trip = (m: unknown) => decode(encode(m).buffer);

describe('los mensajes entre la ventana y el motor de Rust', () => {
  test('llegan igual, con sus binarios en su sitio y de su tipo', () => {
    const message = {
      t: 'x',
      text: 'ñ €',
      list: [1, null, { deep: Uint8Array.of(1, 2, 3) }],
      sound: Int16Array.of(-1, 300),
      image: Uint8Array.of(9, 8).buffer,
      empty: new Uint8Array(0),
    };
    expect(trip(message)).toEqual(message);
  });

  test('de una vista viaja solo su trozo', () => {
    expect(trip({ b: Uint8Array.of(1, 2, 3, 4).subarray(1, 3) })).toEqual({ b: Uint8Array.of(2, 3) });
  });

  test('un Buffer llega como Uint8Array', () => {
    expect(trip({ b: Buffer.from([5, 6]) })).toEqual({ b: Uint8Array.of(5, 6) });
  });

  test('lo que JSON perdería sin avisar falla', () => {
    expect(() => encode({ m: new Map([[1, 2]]) })).toThrow(/Map o Set/);
    expect(() => encode({ m: new Set([1]) })).toThrow(/Map o Set/);
  });
});

/** Un mensaje como el que hace Rust con una imagen comprimida: el JSON dice lo que mide entera. */
function compressed(size: number, block: number[]) {
  const head = Buffer.from(JSON.stringify({ rgba: { $bin: 'ArrayBuffer', n: size } }));
  const all = Buffer.alloc(4 + head.length + block.length);
  all.writeUInt32LE(head.length);
  head.copy(all, 4);
  all.set(block, 4 + head.length);
  return new Uint8Array(all).buffer;
}
const pixels = (size: number, block: number[]) => [...new Uint8Array((decode(compressed(size, block)) as { rgba: ArrayBuffer }).rgba)];

describe('las imágenes comprimidas (LZ4)', () => {
  test('una copia que se pisa a sí misma repite lo que lleva', () => {
    // 2 literales; copia de 10 desde 2 atrás; 1 literal
    expect(pixels(13, [0x26, 7, 8, 2, 0, 0x10, 9])).toEqual([7, 8, 7, 8, 7, 8, 7, 8, 7, 8, 7, 8, 9]);
  });

  test('los largos que no caben en medio byte siguen en los de detrás', () => {
    const literal = Array.from({ length: 15 + 255 + 3 }, (_, i) => i & 255);
    // copia de 15 + 255 + 0 + 4 desde 1 atrás, y un literal
    const block = [0xff, 255, 3, ...literal, 1, 0, 255, 0, 0x10, 1];
    expect(pixels(literal.length + 274 + 1, block)).toEqual([...literal, ...Array(274).fill(literal.at(-1)), 1]);
  });

  test('una que no mide lo que dice falla', () => {
    expect(() => pixels(50, [0x10, 1])).toThrow('imagen de 1 bytes, y no 50');
  });
});
