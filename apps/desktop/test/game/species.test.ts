import { expect, test } from 'vitest';
import { speciesName } from '../../src/game/species';

test('nombres de especies en español', () => {
  expect(speciesName(1)).toBe('Bulbasaur');
  expect(speciesName(152)).toBe('Chikorita');
  expect(speciesName(493)).toBe('Arceus');
});

test('especie desconocida', () => {
  expect(speciesName(999)).toBe('#999');
  expect(speciesName(0)).toBe('#0');
});
