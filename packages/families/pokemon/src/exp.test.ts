import { expect, test } from 'vitest';
import { benchExp, capFor, isSharePercent, type Leaders } from './exp';

test.each([
  [300, 50, 150],
  [301, 50, 150],
  [1000, 70, 700],
  [1, 50, 1],
  [300, 100, 300],
  [0, 50, 0],
  [300, 0, 0],
])('de %i, el %i %% son %i', (exp, percent, expected) => {
  expect(benchExp(exp, percent)).toBe(expected);
});

test('una parte es un entero de 1 a 100', () => {
  expect([1, 50, 100].every(isSharePercent)).toBe(true);
  expect([0, -5, 101, 50.5, NaN].some(isSharePercent)).toBe(false);
});

test('el tope va por cuántas medallas hay, no baja y se queda entre 1 y 100', () => {
  const leaders: Leaders = [
    ['Uno', 10],
    ['Dos', 20],
    ['Tres', 15],
  ];
  expect(capFor(leaders, 0, null)).toEqual({ leader: 'Uno', level: 10, limit: null });
  expect(capFor(leaders, 0b10, 3)).toEqual({ leader: 'Dos', level: 20, limit: 23 });
  expect(capFor(leaders, 0b11, 0)).toEqual({ leader: 'Tres', level: 15, limit: 20 });
  expect([-50, 100].map((offset) => capFor(leaders, 0, offset).limit)).toEqual([1, 100]);
});
