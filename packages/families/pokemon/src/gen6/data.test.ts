import { expect, test } from 'vitest';
import { abilityName, baseStats, itemMax, itemName, moveName, speciesName, speciesTypes } from '../index';

test('X e Y tienen sus propias tablas, también para las especies antiguas', () => {
  for (const gen of [4, 5] as const) {
    expect(speciesTypes(282, 0, gen)).toEqual(['psychic']);
    expect(baseStats(25, 0, gen)?.def).toBe(30);
  }
  expect(speciesTypes(282, 0, 6)).toEqual(['psychic', 'fairy']);
  expect(baseStats(25, 0, 6)?.def).toBe(40);
  expect(speciesTypes(493, 17, 5)).toEqual(['normal']);
  expect(speciesTypes(493, 17, 6)).toEqual(['fairy']);
  expect(baseStats(6, 2, 6)?.spa).toBe(159);
});

test('límites de X e Y', () => {
  expect(speciesName(721)).toBe('Volcanion');
  expect(speciesName(722)).toBe('#722');
  expect(abilityName(188)).toBe('Rompeaura');
  expect(moveName(617)).toBe('Luz Aniquiladora');
  expect(itemMax(6)).toBe(717);
  expect(itemName(717, 6)).toBe('Megaguante');
  expect(itemName(718, 6)).toBeNull();
  expect(itemName(660, 6)).toBe('Charizardita X');
  expect(itemName(660, 5)).toBeNull();
});
