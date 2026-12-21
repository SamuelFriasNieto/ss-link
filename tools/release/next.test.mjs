import { describe, expect, test } from 'vitest';
import { rehearsalVersion } from './next.mjs';

describe('la versión con la que se ensaya un PR', () => {
  test('una más que la última publicada, para ensayar la actualización desde ella', () => {
    expect(rehearsalVersion({ tags: ['v0.3.0'], packageVersion: '0.3.0' })).toBe('0.3.1');
    expect(rehearsalVersion({ tags: ['v0.3.9', 'v0.3.10', 'v0.2.50'], packageVersion: '0.3.0' })).toBe('0.3.11'); // por número, no por texto
  });

  test('si package.json va por delante de la última etiqueta, una más que package.json', () => {
    expect(rehearsalVersion({ tags: ['v0.3.7'], packageVersion: '0.4.0' })).toBe('0.4.1');
  });

  test('sin ninguna publicada, la de package.json; las etiquetas que no son versiones no cuentan', () => {
    expect(rehearsalVersion({ tags: [], packageVersion: '0.3.0' })).toBe('0.3.0');
    expect(rehearsalVersion({ tags: ['v9', 'prueba', 'v1.0.0-beta'], packageVersion: '0.3.0' })).toBe('0.3.0');
  });

  test.each(['0.4', '0.4.0-beta', 'v0.4.0'])('una versión mal escrita en package.json se dice: %s', (packageVersion) => {
    expect(() => rehearsalVersion({ tags: [], packageVersion })).toThrow(new RegExp(`package\\.json.*${packageVersion}`));
  });
});
