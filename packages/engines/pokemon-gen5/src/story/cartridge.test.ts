import { expect, test } from 'vitest';
import { cartridge, COPY, FakeSave } from '../test/fake-save';
import { copyIsValid, lastCopy, lastSaved } from './cartridge';

const saved = (name: string, count: number) => new FakeSave().begin({ name }).seal(count);

test('las dos copias iguales, como las deja el juego: vale cualquiera', () => {
  const sram = cartridge(saved('MAYA', 3));
  expect(lastCopy(sram)).toBe(0);
  expect([0, COPY].map((at) => copyIsValid(sram, at))).toEqual([true, true]);
  expect(lastSaved(sram)).toEqual(saved('MAYA', 3).bytes.slice(0, 0x23f00));
});

test('cuenta la que se ha guardado más veces', () => {
  expect(lastCopy(cartridge(saved('A', 3), saved('B', 4)))).toBe(COPY);
  expect(lastCopy(cartridge(saved('A', 5), saved('B', 4)))).toBe(0);
});

test('una a medio escribir no vale, aunque sea la última: ni con el pie roto ni con un bloque que no cuadra', () => {
  for (const broken of [0x23f00, 0x23f9a, 0x18400, 0x19404, 0x20100, 0x21204]) {
    const last = saved('B', 4);
    last.bytes[broken] ^= 1;
    expect(lastCopy(cartridge(saved('A', 3), last))).toBe(0);
  }
});

test('un cartucho vacío, o uno más pequeño, no tiene nada guardado', () => {
  expect(lastSaved(cartridge(null))).toBeNull();
  expect(lastSaved(new Uint8Array(0x80000))).toBeNull();
  expect(lastSaved(new Uint8Array(0x1000))).toBeNull();
});
