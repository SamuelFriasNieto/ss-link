import { expect, test } from 'vitest';
import { PRIZES as SINNOH } from '../games/pt/prize';
import { PRIZES as JOHTO } from '../tables';
import { prizeFor } from './prize';

test.each([
  ['en Platino, Roco, con el último a nivel 14', SINNOH, 62, 14, false, 1680],
  ['en Platino, Cintia, con el último a nivel 62', SINNOH, 69, 62, false, 12_400],
  ['en Platino, una clase que no está en la tabla', SINNOH, 105, 10, false, 0],
  ['Joven Chano, con su Rattata de nivel 4', JOHTO, 2, 4, false, 64],
  ['un líder, con el último a nivel 13', JOHTO, 66, 13, false, 1560],
  ['un entrenador que saca dos a la vez', JOHTO, 8, 10, true, 320],
  ['una clase que no está en la tabla', JOHTO, 200, 10, false, 160],
])('%s', (_what, prizes, trainerClass, level, pair, prize) => {
  expect(prizeFor(prizes, trainerClass, level, pair)).toBe(prize);
});
