import { describe, expect, test } from 'vitest';
import type { Generation } from './generation';
import { itemMax, itemName } from './item';

describe('itemName', () => {
  // Los números son los del juego, no los de PokeAPI.
  test.each([
    [1, 'Master Ball'],
    [149, 'Baya Zreza'],
    [234, 'Restos'],
    [239, 'Semilla Milagro'],
    [249, 'Carbón'],
  ])('nombre en español del objeto %i: %s', (id, name) => {
    expect(itemName(id)).toBe(name);
  });

  test('el último de cada generación', () => {
    expect([itemMax(4), itemMax(5)]).toEqual([536, 626]);
  });

  // La numeración sigue, pero Blanco y Negro dieron otro uso a unos pocos números.
  test.each([
    [571, null, 'Pluma Bella'],
    [137, 'Carta Hierba', 'Carta Inicial'],
    [486, 'Bonguri Amarillo', 'Bonguri Azul'],
    [426, 'MO07', null],
    [234, 'Restos', 'Restos'],
    [627, null, null],
  ])('el %i es %s en la 4.ª generación y %s en la 5.ª', (id, gen4, gen5) => {
    expect([itemName(id), itemName(id, 5)]).toEqual([gen4, gen5]);
  });

  test.each<[number, Generation, string | null]>([
    [13, 3, 'Potion'],
    [200, 3, 'Restes'],
    [17, 4, 'Potion'],
    [234, 4, 'Restes'],
    [137, 4, 'Lettre Herbe'],
    [137, 5, 'Lettre Salut'],
    [234, 5, 'Restes'],
    [426, 5, null],
    [571, 5, 'Jolie Plume'],
    [686, 6, 'Baie Selro'],
  ])('en francés, el %i de la %i.ª generación: %s', (id, generation, name) => {
    expect(itemName(id, generation, 'fr')).toBe(name);
  });

  test('en cada idioma tienen nombre los mismos números', () => {
    for (const generation of [3, 4, 5, 6] as const) {
      const named = (locale: 'es' | 'fr') =>
        Array.from({ length: itemMax(generation) + 1 }, (_, id) => id).filter((id) => itemName(id, generation, locale) !== null);
      expect(named('fr'), `${generation}`).toEqual(named('es'));
    }
  });

  test.each([0, -1, 1.5, 537])('lo que no es un objeto de Gen 4 (%s): null', (id) => {
    expect(itemName(id)).toBeNull();
  });
});
