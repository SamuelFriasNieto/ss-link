import { expect, test } from 'vitest';
import { encodeMessages5 } from '../testing';
import { decodeMessages5 } from './msg';

const TEXTS = ['-----', 'Síntesis', '', 'Nidoran♀', 'Un nombre bastante largo, para que la clave dé la vuelta'];

test('los textos de un archivo, en su orden', () => {
  expect(decodeMessages5(encodeMessages5(TEXTS))).toEqual(TEXTS);
  expect(decodeMessages5(encodeMessages5([]))).toEqual([]);
});

// Bytes escritos a mano, para no comprobar el cifrado solo contra sí mismo: «Ab» y el fin, con la clave 0x7C89 del primer texto.
test('la clave empieza en 0x7C89 y gira tres bits en cada carácter', () => {
  const units = [0x41 ^ 0x7c89, 0x62 ^ 0xe44b, 0xffff ^ 0x225f];
  const bytes = new Uint8Array(16 + 12 + 6);
  const dv = new DataView(bytes.buffer);
  dv.setUint16(0, 1, true);
  dv.setUint16(2, 1, true);
  dv.setUint32(12, 16, true);
  dv.setUint32(20, 12, true);
  dv.setUint16(24, 3, true);
  units.forEach((u, i) => dv.setUint16(28 + i * 2, u, true));
  expect(decodeMessages5(bytes)).toEqual(['Ab']);
});

test('lo que no es un archivo de textos, o está cortado o mal cifrado, es null', () => {
  const good = encodeMessages5(TEXTS);
  expect(decodeMessages5(new Uint8Array(4))).toBeNull();
  expect(decodeMessages5(new Uint8Array(64).fill(0xff))).toBeNull();
  for (const length of [14, 18, 40, good.length - 2]) expect(decodeMessages5(good.slice(0, length)), String(length)).toBeNull();
  const broken = good.slice();
  broken[good.length - 1] ^= 1; // el fin del último texto
  expect(decodeMessages5(broken)).toBeNull();
});
