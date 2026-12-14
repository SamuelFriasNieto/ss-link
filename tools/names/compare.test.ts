import { expect, test } from 'vitest';
import { differences, unnamed } from './compare';

const app = (n: number) => ['-', 'Fotosíntesis', 'Placaje'][n] ?? null;

test('los nombres que difieren de la lista de la app, con su número', () => {
  expect(differences(['-', 'Síntesis', 'Placaje'], app)).toEqual([{ id: 1, app: 'Fotosíntesis', game: 'Síntesis' }]);
});

test('sin diferencias, nada', () => {
  expect(differences(['-', 'Fotosíntesis'], app)).toEqual([]);
});

test('lo que la app no nombra no es una diferencia: se cuenta aparte', () => {
  expect(differences(['-', 'Fotosíntesis', 'Placaje', 'Nuevo'], app)).toEqual([]);
});

test('los huecos que la app no nombra y la ROM sí escribe, en orden', () => {
  expect(unnamed(['-', 'Síntesis', 'Placaje', 'Nuevo', '', 'Otro'], app)).toEqual([
    { id: 3, app: null, game: 'Nuevo' },
    { id: 5, app: null, game: 'Otro' },
  ]);
});

test('el 0 no es un nombre: no cuenta', () => {
  expect(differences(['Ninguno', 'Fotosíntesis'], app)).toEqual([]);
  expect(unnamed(['Ninguno'], () => null)).toEqual([]);
});
