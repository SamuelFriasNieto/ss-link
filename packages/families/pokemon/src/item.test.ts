import { describe, expect, test } from 'vitest';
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

  test.each([0, -1, 1.5, 537])('lo que no es un objeto de Gen 4 (%s): null', (id) => {
    expect(itemName(id)).toBeNull();
  });
});
