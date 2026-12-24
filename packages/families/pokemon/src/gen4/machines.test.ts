import { expect, test } from 'vitest';
import { machineMove } from './machines';

test('el movimiento de cada MT y MO, por su número de objeto', () => {
  expect(machineMove(328)).toBe(264); // MT01, Puño Certero
  expect(machineMove(332)).toBe(46); // MT05, Rugido
  expect(machineMove(419)).toBe(433); // MT92, Espacio Raro
  expect(machineMove(420)).toBe(15); // MO01, Corte
  expect(machineMove(427)).toBe(431); // MO08, Treparrocas
});

test('la MO05 no es la misma en todos los juegos: null, como lo que no es una máquina', () => {
  expect(machineMove(424)).toBeNull();
  expect(machineMove(17)).toBeNull();
  expect(machineMove(428)).toBeNull();
});
