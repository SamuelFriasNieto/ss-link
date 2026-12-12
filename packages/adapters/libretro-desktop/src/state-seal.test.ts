import { describe, expect, test } from 'vitest';
import { seal, unseal } from './state-seal';

describe('sello de un estado: melonDS no comprueba su contenido, y con uno dañado puede colgarse', () => {
  test('el sello es la suma CRC-32 de los datos, al final y con el byte menos significativo primero', () => {
    expect(seal(Uint8Array.of(1, 2, 3))).toEqual(Uint8Array.of(1, 2, 3, 0x1d, 0x80, 0xbc, 0x55));
  });

  test('lo sellado se abre tal cual', () => {
    expect(unseal(Uint8Array.of(1, 2, 3, 0x1d, 0x80, 0xbc, 0x55))).toEqual(Uint8Array.of(1, 2, 3));
  });

  test.each([
    ['un byte cambiado', [1, 2, 4, 0x1d, 0x80, 0xbc, 0x55]],
    ['cortado', [1, 2, 3, 0x1d, 0x80, 0xbc]],
    ['sin datos', [0, 0, 0, 0]],
    ['más corto que el sello', [1, 2]],
  ])('%s no se abre', (_name, bytes) => {
    expect(unseal(Uint8Array.from(bytes))).toBeNull();
  });
});
