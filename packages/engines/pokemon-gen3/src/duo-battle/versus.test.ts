import { expect, test } from 'vitest';
import { Faced } from './versus';

test('uno individual: cuentan todos los que se han tenido delante', () => {
  const faced = new Faced([0, 1]);
  faced.sends(0, 2);
  faced.sends(0, 0);
  expect(faced.falls(1)).toBe(0b101);
  faced.sends(1, 3); // el siguiente solo ha visto al que queda
  expect(faced.falls(1)).toBe(0b001);
  expect(faced.falls(0)).toBe(0b1010);
});

test('uno doble: cada uno tiene delante a los dos del otro', () => {
  const faced = new Faced([0, 0, 1, 2]);
  faced.falls(2);
  faced.sends(1, 4); // ese ya no ve al que ha caído
  faced.sends(2, 3);
  expect([faced.falls(1), faced.falls(3)]).toEqual([0b1001, 0b1011]);
  expect(faced.falls(0)).toBe(0b10101);
});

test('un combatiente que no hay no cuenta', () => {
  const faced = new Faced([0, 0]);
  faced.sends(3, 5);
  expect([faced.falls(3), faced.falls(0)]).toEqual([0, 1]);
});
