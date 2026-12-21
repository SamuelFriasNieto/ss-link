import { expect, test } from 'vitest';
import { requireSameProgram, missingRole, required, UnavailableTest, partnerPath } from './game';

test('admite versiones del mismo programa y explica las mezclas', () => {
  expect(() => requireSameProgram('a', 'a')).not.toThrow();
  expect(() => requireSameProgram('a', 'b')).toThrow(/mismo programa/);
});

test('solo omite un caso por un papel que usa y conserva su motivo', () => {
  const absent = { ausente: 'sin Liga' };
  expect(missingRole([{ trainer: 1 }, absent])).toBe('sin Liga');
  expect(missingRole([{ trainer: 1 }])).toBeUndefined();
});

test('un papel ausente se distingue de un fallo de la prueba', () => {
  expect(() => required({ ausente: 'sin acompañante' })).toThrow(UnavailableTest);
  expect(required({ trainer: 1 })).toEqual({ trainer: 1 });
});

test('la segunda ROM se valida antes de arrancar la prueba', () => {
  const args = ['a', '--rom-b', 'b', 'c'];
  expect(partnerPath(args)).toBe('b');
  expect(args).toEqual(['a', 'c']);
  expect(partnerPath(args)).toBeUndefined();
  expect(() => partnerPath(['a', '--rom-b'])).toThrow(/Falta la ROM/);
});
