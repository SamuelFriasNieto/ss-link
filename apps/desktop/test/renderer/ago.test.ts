import { expect, test } from 'vitest';
import { ago } from '../../src/renderer/ago';

const MIN = 60_000;
test.each([
  [0, 'ahora mismo'],
  [59_000, 'ahora mismo'],
  [MIN, 'hace 1 min'],
  [59 * MIN, 'hace 59 min'],
  [60 * MIN, 'hace 1 h'],
  [23.9 * 60 * MIN, 'hace 23 h'],
  [24 * 60 * MIN, 'hace 1 d'],
  [40 * 24 * 60 * MIN, 'hace 40 d'],
  [-5 * MIN, 'ahora mismo'], // el reloj del PC se ha movido
])('hace %s ms: %s', (ms, text) => {
  expect(ago(1_000_000_000_000 - ms, 1_000_000_000_000)).toBe(text);
});
