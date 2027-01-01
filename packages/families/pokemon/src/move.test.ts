import { expect, test } from 'vitest';
import { moveName } from './move';

test('el nombre en español de los movimientos hasta la quinta generación', () => {
  expect(moveName(33)).toBe('Placaje');
  expect(moveName(75)).toBe('Hoja Afilada');
  expect(moveName(503)).toBe('Escaldar');
  expect(moveName(559)).toBe('Rayo Fusión');
});

test('en francés', () => {
  expect([33, 235, 503].map((id) => moveName(id, 'fr'))).toEqual(['Charge', 'Synthèse', 'Ébullition']);
  expect(moveName(622, 'fr')).toBeNull();
});

test.each([0, 622, -1, 1.5])('%s no es un movimiento', (id) => {
  expect(moveName(id)).toBeNull();
});
