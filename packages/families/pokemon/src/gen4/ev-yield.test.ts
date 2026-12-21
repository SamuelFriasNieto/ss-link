import { describe, expect, test } from 'vitest';
import { evYield, evYieldText } from './ev-yield';

const s = (hp: number, atk: number, def: number, spa: number, spd: number, spe: number) => ({ hp, atk, def, spa, spd, spe });

describe('puntos de esfuerzo que da una especie de Gen 4', () => {
  test('los de una especie, en el orden de StatSet', () => {
    expect(evYield(25)).toEqual(s(0, 0, 0, 0, 0, 2)); // Pikachu
    expect(evYield(16)).toEqual(s(0, 0, 0, 0, 0, 1)); // Pidgey
    expect(evYield(95)).toEqual(s(0, 0, 1, 0, 0, 0)); // Onix
    expect(evYield(113)).toEqual(s(2, 0, 0, 0, 0, 0)); // Chansey
    expect(evYield(160)).toEqual(s(0, 2, 1, 0, 0, 0)); // Feraligatr
  });

  test('las formas con los suyos propios', () => {
    expect(evYield(386, 0)).toEqual(s(0, 1, 0, 1, 0, 1)); // Deoxys normal
    expect(evYield(386, 1)).toEqual(s(0, 2, 0, 1, 0, 0)); // Ataque
    expect(evYield(386, 2)).toEqual(s(0, 0, 2, 0, 1, 0)); // Defensa
    expect(evYield(386, 3)).toEqual(s(0, 0, 0, 0, 0, 3)); // Velocidad
    expect(evYield(413, 1)).toEqual(s(0, 0, 2, 0, 0, 0)); // Wormadam Arena
    expect(evYield(413, 2)).toEqual(s(0, 0, 1, 0, 1, 0)); // Wormadam Basura
  });

  test('las formas que no cambian, o que no existen, dan los de la especie', () => {
    expect(evYield(201, 20)).toEqual(evYield(201)); // Unown
    expect(evYield(386, 9)).toEqual(evYield(386));
  });

  test('una especie que no es de Gen 4 no tiene', () => {
    expect(evYield(0)).toBeNull();
    expect(evYield(494)).toBeNull();
    expect(evYield(1.5)).toBeNull();
  });
});

describe('el texto de los puntos de esfuerzo', () => {
  test('largo y corto, solo las estadísticas que dan, en el orden del juego', () => {
    expect(evYieldText(s(0, 2, 1, 0, 0, 0))).toBe('2 Ataque · 1 Defensa');
    expect(evYieldText(s(0, 2, 1, 0, 0, 0), 'short')).toBe('2 At. · 1 Def.');
    expect(evYieldText(s(1, 0, 0, 0, 1, 1), 'short')).toBe('1 PS · 1 Def. Esp. · 1 Vel.');
    expect(evYieldText(s(0, 0, 0, 1, 0, 0))).toBe('1 At. Esp.');
  });

  test('sin ninguno, vacío', () => {
    expect(evYieldText(s(0, 0, 0, 0, 0, 0))).toBe('');
  });
});
