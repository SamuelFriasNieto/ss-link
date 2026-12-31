import { expect, test } from 'vitest';
import { speciesName } from './species';

test('nombres de especies en español', () => {
  expect(speciesName(1)).toBe('Bulbasaur');
  expect(speciesName(152)).toBe('Chikorita');
  expect(speciesName(493)).toBe('Arceus');
  expect(speciesName(495)).toBe('Snivy');
  expect(speciesName(649)).toBe('Genesect');
});

test('en francés tienen su propio nombre; en inglés, el mismo que en español', () => {
  expect([1, 29, 122, 493, 649, 669, 721].map((id) => speciesName(id, 'fr'))).toEqual([
    'Bulbizarre',
    'Nidoran♀',
    'M. Mime',
    'Arceus',
    'Genesect',
    'Flabébé',
    'Volcanion',
  ]);
  expect(speciesName(1, 'en')).toBe('Bulbasaur');
  expect(speciesName(999, 'fr')).toBe('#999');
});

test('especie desconocida', () => {
  expect(speciesName(999)).toBe('#999');
  expect(speciesName(0)).toBe('#0');
});
