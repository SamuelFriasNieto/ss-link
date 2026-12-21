import { describe, expect, test } from 'vitest';
import { titleProblem } from './pr-title.mjs';

describe('el título del PR, que al unir con squash es el commit en main y la línea del changelog', () => {
  test.each([
    'feat: puntos de esfuerzo de cada rival',
    'fix(desktop): la app publicada dice su versión',
    'feat(hgss)!: los combates en pareja cambian de formato',
    'chore(main): release 0.4.0',
    'refactor(pokemon-hgss): separar la lectura del equipo',
    'docs(adr): 0017 con release-please',
    'perf(libretro): menos copias por fotograma',
    'revert: feat(desktop): selector de juegos',
  ])('vale: %s', (title) => expect(titleProblem(title)).toBeNull());

  test.each([
    ['sin tipo', 'Añadir el selector de juegos'],
    ['tipo desconocido', 'feature: selector de juegos'],
    ['tipo en mayúsculas', 'Feat: selector de juegos'],
    ['sin espacio tras los dos puntos', 'fix:la versión'],
    ['sin descripción', 'fix(desktop): '],
    ['ámbito vacío', 'fix(): la versión'],
    ['vacío', ''],
  ])('no vale (%s): %s', (_, title) => expect(titleProblem(title)).toMatch(/tipo\(ámbito\): descripción/));
});
