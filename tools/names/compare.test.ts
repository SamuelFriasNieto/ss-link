import { expect, test } from 'vitest';
import { differences } from './compare';

const app = (n: number) => ['-', 'Fotosíntesis', 'Placaje'][n] ?? null;

test('los nombres que difieren de la lista de la app, con su número', () => {
  expect(differences(['-', 'Síntesis', 'Placaje'], app)).toEqual([{ id: 1, app: 'Fotosíntesis', game: 'Síntesis' }]);
});

test('sin diferencias, nada', () => {
  expect(differences(['-', 'Fotosíntesis'], app)).toEqual([]);
});

test('lo que la app no conoce también difiere', () => {
  expect(differences(['-', 'Fotosíntesis', 'Placaje', 'Nuevo'], app)).toEqual([{ id: 3, app: null, game: 'Nuevo' }]);
});

test('el 0 no es un nombre: no cuenta', () => {
  expect(differences(['Ninguno', 'Fotosíntesis'], app)).toEqual([]);
});
