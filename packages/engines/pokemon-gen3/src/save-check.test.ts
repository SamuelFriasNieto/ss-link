import { isUnavailable, SAVE_CHECK } from '@ss-link/core';
import { expect, test } from 'vitest';
import { FakeGame, sessionOf } from './test/fake-game';
import { emptyCartridge, writeSlot } from './test/fake-save';

const accepts = (save: Uint8Array) => {
  const check = sessionOf(new FakeGame()).ctx.capabilities.get(SAVE_CHECK);
  if (isUnavailable(check)) throw new Error(check.reason);
  return check.accepts(save);
};
const saved = (...args: Parameters<typeof writeSlot> extends [unknown, ...infer R] ? R : never) => {
  const flash = emptyCartridge();
  writeSlot(flash, ...args);
  return flash;
};

test('una partida de Esmeralda, guardada en cualquiera de las dos mitades', () => {
  expect(accepts(saved(0))).toBe(true);
  expect(accepts(saved(1, { count: 8 }))).toBe(true);
});

test('con la hora que añaden otros emuladores detrás, también', () => {
  const whole = new Uint8Array(0x20010);
  whole.set(saved(0));
  expect(accepts(whole)).toBe(true);
});

test('Rubí y Zafiro (0) y Rojo Fuego y Verde Hoja (1) tienen el mismo formato, pero no son', () => {
  expect(accepts(saved(0, { key: 0 }))).toBe(false);
  expect(accepts(saved(0, { key: 1 }))).toBe(false);
});

test('vacía, cortada o con algo que no cuadra, no', () => {
  expect(accepts(emptyCartridge())).toBe(false);
  expect(accepts(new Uint8Array(0))).toBe(false);
  expect(accepts(saved(0).subarray(0, 0x5000))).toBe(false);
  const broken = saved(0);
  broken[0x3100] ^= 1;
  expect(accepts(broken)).toBe(false);
  writeSlot(broken, 1, { count: 2 }); // si el último guardado se cortó, queda el otro
  expect(accepts(broken)).toBe(true);
});

test('con un Buffer de Node, cuyo `slice` no copia, lee la clave del mismo sitio', () => {
  class Shared extends Uint8Array<ArrayBuffer> {
    override slice(from?: number, to?: number) {
      return this.subarray(from, to);
    }
  }
  expect(accepts(new Shared(saved(0).buffer))).toBe(true);
  expect(accepts(new Shared(saved(0, { key: 0 }).buffer))).toBe(false);
});
