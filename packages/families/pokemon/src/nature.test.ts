import { describe, expect, test } from 'vitest';
import { natureInfo } from './nature';

describe('naturalezas', () => {
  test.each([
    [3, 'Firme', 'atk', 'spa'],
    [5, 'Osada', 'def', 'atk'],
    [10, 'Miedosa', 'spe', 'atk'],
    [13, 'Alegre', 'spe', 'spa'],
    [15, 'Modesta', 'spa', 'atk'],
    [20, 'Serena', 'spd', 'atk'],
    [22, 'Grosera', 'spd', 'spe'],
  ])('%s es %s: sube %s y baja %s', (n, name, up, down) => {
    expect(natureInfo(n, 'es')).toEqual({ name, up, down });
  });

  test.each([
    [0, 'Fuerte'],
    [6, 'Dócil'],
    [12, 'Seria'],
    [18, 'Tímida'],
    [24, 'Rara'],
  ])('%s (%s) es neutra: no sube ni baja nada', (n, name) => {
    expect(natureInfo(n, 'es')).toEqual({ name, up: null, down: null });
  });

  test('las 25 tienen nombre distinto y 5 son neutras', () => {
    const all = Array.from({ length: 25 }, (_, n) => natureInfo(n, 'es')!);
    expect(new Set(all.map((x) => x.name)).size).toBe(25);
    expect(all.filter((x) => x.up === null)).toHaveLength(5);
  });

  test.each([-1, 25, 1.5, NaN])('%s no es una naturaleza', (n) => {
    expect(natureInfo(n, 'es')).toBeNull();
  });
});
