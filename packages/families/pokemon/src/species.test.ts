import { expect, test } from 'vitest';
import { speciesName } from './species';

test('nombres de especies en español', () => {
  expect(speciesName(1)).toBe('Bulbasaur');
  expect(speciesName(152)).toBe('Chikorita');
  expect(speciesName(493)).toBe('Arceus');
  expect(speciesName(495)).toBe('Snivy');
  expect(speciesName(649)).toBe('Genesect');
});

test('especie desconocida', () => {
  expect(speciesName(999)).toBe('#999');
  expect(speciesName(0)).toBe('#0');
});
