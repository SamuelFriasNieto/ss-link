import { expect, test } from 'vitest';
import { decodeText4, encodeText4 } from './text4';

test('decodifica letras, números y espacio, y se detiene en 0xFFFF', () => {
  expect(decodeText4(Uint16Array.of(0x012b, 0x0145, 0x0121, 0x01de, 0xffff, 0x012b))).toBe('Aa0 ');
});

test('ida y vuelta con ñ y tildes', () => {
  expect(decodeText4(encodeText4('Ñandú'))).toBe('Ñandú');
});

test('codifica con terminador', () => {
  expect(Array.from(encodeText4('A'))).toEqual([0x012b, 0xffff]);
});

test('los nombres de los entrenadores van comprimidos', () => {
  // El de un sabio de la Torre Bellsprout, tal como lo deja SoulSilver España en la memoria.
  expect(decodeText4(Uint16Array.of(0xf100, 0x273c, 0x1aad, 0x526b, 0xffff, 0x0227, 0xc2d8, 0x0227))).toBe('Roque');
});
