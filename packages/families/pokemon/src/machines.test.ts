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

test('en la 5.ª y la 6.ª generación son otros, y las últimas MT van en otro sitio', () => {
  for (const generation of [5, 6] as const) {
    expect(machineMove(328, generation)).toBe(468); // MT01, Afilagarras
    expect(machineMove(336, generation)).toBe(474); // MT09, Carga Tóxica
    expect(machineMove(424, generation)).toBe(127); // MO05, Cascada
    expect(machineMove(618, generation)).toBe(528); // MT93, Voltio Cruel
    expect(machineMove(620, generation)).toBe(555); // MT95, Alarido
    expect(machineMove(426, generation)).toBeNull();
  }
  expect(machineMove(425, 5)).toBe(291); // MO06, Buceo
  expect(machineMove(425, 6)).toBeNull();
  expect(machineMove(346, 5)).toBe(477); // MT19, Telequinesis
  expect(machineMove(346, 6)).toBe(355); // MT19, Respiro
  expect(machineMove(690, 6)).toBe(267); // MT96, Adaptación
  expect(machineMove(694, 6)).toBe(590); // MT100, Confidencia
  expect(machineMove(690, 5)).toBeNull();
  expect(machineMove(618)).toBeNull();
});
