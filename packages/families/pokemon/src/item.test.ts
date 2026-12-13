import { describe, expect, test } from 'vitest';
import { ITEM_MAX, itemName } from './item';

describe('itemName', () => {
  // Los números son los de la cuarta generación, no los de PokeAPI.
  test.each([
    [1, 'Master Ball'],
    [149, 'Baya Zreza'],
    [234, 'Restos'],
    [239, 'Semilla Milagro'],
    [249, 'Carbón'],
  ])('nombre en español del objeto %i: %s', (id, name) => {
    expect(itemName(id)).toBe(name);
  });

  test.each([0, -1, 1.5, ITEM_MAX + 1])('lo que no es un objeto de Gen 4 (%s): null', (id) => {
    expect(itemName(id)).toBeNull();
  });
});
