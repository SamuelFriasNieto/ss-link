import { describe, expect, test } from 'vitest';
import { speciesTypes } from './types';

describe('tipos de cada especie en Gen 4', () => {
  test('uno, o dos en el orden del juego', () => {
    expect(speciesTypes(25)).toEqual(['electric']);
    expect(speciesTypes(130)).toEqual(['water', 'flying']); // Gyarados
    expect(speciesTypes(74)).toEqual(['rock', 'ground']); // Geodude
    expect(speciesTypes(81)).toEqual(['electric', 'steel']); // Magnemite
    expect(speciesTypes(461)).toEqual(['dark', 'ice']); // Weavile
  });

  test('son los de Gen 4, sin Hada', () => {
    expect(speciesTypes(35)).toEqual(['normal']); // Clefairy
    expect(speciesTypes(176)).toEqual(['normal', 'flying']); // Togetic
    expect(speciesTypes(282)).toEqual(['psychic']); // Gardevoir
    expect(speciesTypes(479, 1)).toEqual(['electric', 'ghost']); // Rotom Calor: Fuego desde Gen 5
  });

  test('los de su forma', () => {
    expect(speciesTypes(413)).toEqual(['bug', 'grass']); // Wormadam Planta
    expect(speciesTypes(413, 1)).toEqual(['bug', 'ground']); // Arena
    expect(speciesTypes(413, 2)).toEqual(['bug', 'steel']); // Basura
    expect(speciesTypes(492, 1)).toEqual(['grass', 'flying']); // Shaymin Cielo
    expect(speciesTypes(201, 20)).toEqual(['psychic']); // Unown: todas iguales
  });

  // La forma de Arceus es el tipo de su tabla, con la numeración del juego, que tiene «???» en el 9.
  test('Arceus es del tipo de su forma', () => {
    expect(speciesTypes(493)).toEqual(['normal']);
    expect(speciesTypes(493, 8)).toEqual(['steel']);
    expect(speciesTypes(493, 9)).toEqual(['unknown']);
    expect(speciesTypes(493, 10)).toEqual(['fire']);
    expect(speciesTypes(493, 17)).toEqual(['dark']);
  });

  test('los de una especie de Teselia, sin decir la generación', () => {
    expect(speciesTypes(495)).toEqual(['grass']); // Snivy
    expect(speciesTypes(643)).toEqual(['dragon', 'fire']); // Reshiram
    expect(speciesTypes(555, 1)).toEqual(['fire', 'psychic']); // Darmanitan modo Daruma
    expect(speciesTypes(648, 1)).toEqual(['normal', 'fighting']); // Meloetta Danza
  });

  test('en la 5.ª generación cambian los de algunas formas', () => {
    expect(speciesTypes(479, 1, 5)).toEqual(['electric', 'fire']); // Rotom Calor
    expect(speciesTypes(479, 0, 5)).toEqual(['electric', 'ghost']);
    expect(speciesTypes(493, 9, 5)).toEqual(['fire']); // Arceus: ya no hay «???»
    expect(speciesTypes(493, 16, 5)).toEqual(['dark']);
    expect(speciesTypes(35, 0, 5)).toEqual(['normal']); // aún sin Hada
  });

  test('una especie que no existe no los tiene', () => {
    for (const species of [0, 650, 1.5]) expect(speciesTypes(species)).toEqual([]);
  });
});
