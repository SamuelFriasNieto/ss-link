import { describe, expect, test } from 'vitest';
import { offsetInRegion } from './game-memory';

const MAIN = { name: 'main', base: 0x02000000, size: 0x400000 };

describe('offsetInRegion: dónde cae una escritura dentro de una región', () => {
  test('la dirección menos la base', () => {
    expect(offsetInRegion(MAIN, 0x02000000, 4)).toBe(0);
    expect(offsetInRegion(MAIN, 0x023ffffc, 4)).toBe(0x3ffffc);
  });

  test.each([
    ['antes de la región', 0x01fffffc, 4],
    ['después', 0x02400000, 4],
    ['a medias fuera', 0x023ffffe, 4],
    ['en una dirección que no es un número entero', 0x02000000 + 0.5, 4],
  ])('%s no se escribe', (_name, address, length) => {
    expect(offsetInRegion(MAIN, address, length)).toBeNull();
  });
});
