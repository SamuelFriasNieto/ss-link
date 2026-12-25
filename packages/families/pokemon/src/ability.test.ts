import { describe, expect, test } from 'vitest';
import { abilityName } from './ability';

describe('abilityName', () => {
  test('nombre en español de las habilidades', () => {
    expect(abilityName(65)).toBe('Espesura');
    expect(abilityName(51)).toBe('Vista Lince');
    expect(abilityName(124)).toBe('Hurto');
    expect(abilityName(164)).toBe('Terravoltaje');
  });

  test.each([0, -1, 165, 1.5])('lo que no es una habilidad (%s): null', (id) => {
    expect(abilityName(id)).toBeNull();
  });
});
