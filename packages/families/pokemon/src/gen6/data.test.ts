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

test('las formas que llegan con Rubí Omega y Zafiro Alfa', () => {
  expect(speciesTypes(254, 1, 6)).toEqual(['grass', 'dragon']);
  expect(baseStats(383, 1, 6)?.atk).toBe(180);
  expect(speciesTypes(720, 1, 6)).toEqual(['psychic', 'dark']);
});

test('los últimos de la 6.ª generación: los de Rubí Omega y Zafiro Alfa, que tienen más que X e Y', () => {
  expect(speciesName(721)).toBe('Volcanion');
  expect(speciesName(722)).toBe('#722');
  expect([188, 191, 192].map((id) => abilityName(id))).toEqual(['Rompeaura', 'Ráfaga Delta', null]);
  expect([617, 620, 622].map((id) => moveName(id))).toEqual(['Luz Aniquiladora', 'Ascenso Draco', null]);
  expect(moveName(620, 'fr')).toBe('Draco Ascension');
  expect(itemMax(6)).toBe(775);
  expect([717, 753, 776].map((id) => itemName(id, 6))).toEqual(['Megaguante', 'Sceptilita', null]);
  expect(itemName(660, 6)).toBe('Charizardita X');
  expect(itemName(660, 5)).toBeNull();
});
