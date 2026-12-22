import { expect, test } from 'vitest';
import { prizeFor } from './prize';

test.each([
  ['Joven Chano, con su Rattata de nivel 4', 2, 4, false, 64],
  ['un líder, con el último a nivel 13', 66, 13, false, 1560],
  ['un entrenador que saca dos a la vez', 8, 10, true, 320],
  ['una clase que no está en la tabla', 200, 10, false, 160],
])('%s', (_what, trainerClass, level, pair, prize) => {
  expect(prizeFor(trainerClass, level, pair)).toBe(prize);
});
