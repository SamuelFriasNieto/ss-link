import { expect, test } from 'vitest';
import { encodeMessages6 } from '../testing';
import { decodeMessages6 } from './msg';

const TEXTS = ['Écras’Face', '', 'Un nombre bastante largo, para que la clave dé la vuelta', '막치기', 'Nidoran♀'];

test('los textos de un archivo, en su orden', () => {
  expect(decodeMessages6(encodeMessages6(TEXTS))).toEqual(TEXTS);
});

// En japonés todos ocupan lo mismo: lo que sobra va relleno.
test('un texto acaba en su primer cero', () => {
  expect(decodeMessages6(encodeMessages6(['はたく\0\0\0']))).toEqual(['はたく']);
});

test('las órdenes para el juego no se enseñan', () => {
  expect(decodeMessages6(encodeMessages6(['\x10\x02\uBDFFQ', 'Ball\x10\x03\u1101\u00FE\u0100s']))).toEqual(['', 'Balls']);
  expect(decodeMessages6(encodeMessages6(['Ball\x10\x09\u1101']))).toEqual(['Ball']);
});

test('lo que no se puede enseñar sale como «?»', () => {
  expect(decodeMessages6(encodeMessages6(['A\uE000B\u200B']))).toEqual(['A?B?']);
});

test('lo que no es un archivo de textos, o es de la 5.ª generación, es null', () => {
  const good = encodeMessages6(TEXTS);
  for (const length of [4, 14, 18, 40, good.length - 2]) expect(decodeMessages6(good.slice(0, length)), String(length)).toBeNull();
  expect(decodeMessages6(new Uint8Array(64).fill(0xff))).toBeNull();
  const other = good.slice();
  other[good.length - 1] ^= 1;
  expect(decodeMessages6(other)).toBeNull();
});

test('las líneas de una descripción se separan con espacios', () => {
  expect(decodeMessages6(encodeMessages6(['causar\nquemaduras']))).toEqual(['causar quemaduras']);
});
