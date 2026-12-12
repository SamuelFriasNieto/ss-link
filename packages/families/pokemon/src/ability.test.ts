import { describe, expect, test } from 'vitest';
import { abilityName } from './ability';

describe('abilityName', () => {
  test('nombre en español de las habilidades de Gen 4', () => {
    expect(abilityName(65)).toBe('Espesura');
    expect(abilityName(51)).toBe('Vista Lince');
    expect(abilityName(123)).toBeTruthy();
  });

  test.each([0, -1, 124, 1.5])('fuera de Gen 4 (%s): null', (id) => {
    expect(abilityName(id)).toBeNull();
  });
});
