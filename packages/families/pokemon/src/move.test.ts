import { expect, test } from 'vitest';
import { MOVE_MAX, moveName } from './move';

test('el nombre en español de los movimientos de la cuarta generación', () => {
  expect(moveName(33)).toBe('Placaje');
  expect(moveName(75)).toBe('Hoja Afilada');
  expect(MOVE_MAX).toBe(467);
});

test.each([0, 468, -1, 1.5])('%s no es un movimiento', (id) => {
  expect(moveName(id)).toBeNull();
});
