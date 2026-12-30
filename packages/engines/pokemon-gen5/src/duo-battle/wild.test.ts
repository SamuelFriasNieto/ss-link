import { expect, test } from 'vitest';
import { wildTable } from '../test/wild-table';
import { secondWild } from './wild';

/** `random` de esos valores, uno detrás de otro. */
const rolls =
  (...values: number[]) =>
  () =>
    values.shift() ?? 0;
const table = wildTable({
  grass: [
    [504, 5, 7],
    [506, 5, 8],
  ],
  surf: [[550, 20, 25, 1]],
});

test('sale del grupo del primero, con sus probabilidades y sus niveles', () => {
  expect(secondWild(table, { species: 506, level: 8 }, rolls(0.1, 0.99))).toEqual({ species: 504, level: 7, form: 0 });
  expect(secondWild(table, { species: 504, level: 5 }, rolls(0.25, 0))).toEqual({ species: 506, level: 5, form: 0 });
});

test('en el agua, los del agua, con su forma', () => {
  expect(secondWild(table, { species: 550, level: 22 }, rolls(0, 0))).toEqual({ species: 550, level: 20, form: 1 });
});

test('uno que no está en la tabla de la zona, como un errante o un enjambre, se queda sin segundo', () => {
  expect(secondWild(table, { species: 641, level: 40 }, rolls(0))).toBeNull();
  expect(secondWild(table, { species: 504, level: 40 }, rolls(0))).toBeNull();
});

test('un hueco vacío o imposible no da ninguno', () => {
  const bad = wildTable({
    grass: [
      [504, 5, 7],
      [0, 0, 0],
      [700, 5, 5],
      [506, 9, 5],
    ],
  });
  for (const roll of [0.25, 0.45, 0.55]) expect(secondWild(bad, { species: 504, level: 5 }, rolls(roll))).toBeNull();
});
