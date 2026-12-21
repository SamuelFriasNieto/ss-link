import { expect, test } from 'vitest';
import { requireSameProgram, missingRole } from './game';

test('admite versiones del mismo programa y explica las mezclas', () => {
  expect(() => requireSameProgram('a', 'a')).not.toThrow();
  expect(() => requireSameProgram('a', 'b')).toThrow(/mismo programa/);
});

test('solo omite un caso por un papel que usa y conserva su motivo', () => {
  const absent = { ausente: 'sin Liga' };
  expect(missingRole([{ trainer: 1 }, absent])).toBe('sin Liga');
  expect(missingRole([{ trainer: 1 }])).toBeUndefined();
});
