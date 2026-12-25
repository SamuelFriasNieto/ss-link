import { describe, expect, test } from 'vitest';
import { baseStats, baseStatsTotal } from './base-stats';

const s = (hp: number, atk: number, def: number, spa: number, spd: number, spe: number) => ({ hp, atk, def, spa, spd, spe });

describe('stats base', () => {
  test('son las de Gen 4, no las que cambiaron después', () => {
    expect(baseStats(12)).toEqual(s(60, 45, 50, 80, 80, 70)); // Butterfree: At. Esp. 90 desde Gen 6
    expect(baseStats(25)).toEqual(s(35, 55, 30, 50, 40, 90)); // Pikachu: Defensa 40 y Def. Esp. 50 desde Gen 6
  });

  test('una especie cualquiera de HG/SS', () => {
    expect(baseStats(160)).toEqual(s(85, 105, 100, 79, 83, 78)); // Feraligatr
  });

  test.each([
    [0, s(50, 150, 50, 150, 50, 150)], // Deoxys normal
    [1, s(50, 180, 20, 180, 20, 150)], // Ataque
    [2, s(50, 70, 160, 70, 160, 90)], // Defensa
    [3, s(50, 95, 90, 95, 90, 180)], // Velocidad
  ])('Deoxys con forma %s', (form, stats) => {
    expect(baseStats(386, form)).toEqual(stats);
  });

  test('otras formas con stats propias', () => {
    expect(baseStats(487, 1)).toEqual(s(150, 120, 100, 120, 100, 90)); // Giratina Origen
    expect(baseStats(492, 1)).toEqual(s(100, 103, 75, 120, 75, 127)); // Shaymin Cielo
    expect(baseStats(413, 2)).toEqual(s(60, 69, 95, 69, 95, 36)); // Wormadam Basura
    expect(baseStats(479, 5)).toEqual(s(50, 65, 107, 105, 107, 86)); // Rotom Corte
  });

  test('las formas que no cambian las stats, o que no existen, dan las de la especie', () => {
    expect(baseStats(493, 7)).toEqual(baseStats(493)); // Arceus
    expect(baseStats(201, 20)).toEqual(baseStats(201)); // Unown
    expect(baseStats(386, 9)).toEqual(baseStats(386));
  });

  test('las de la 5.ª generación', () => {
    expect(baseStats(495)).toEqual(s(45, 45, 55, 45, 55, 63)); // Snivy
    expect(baseStats(649)).toEqual(s(71, 120, 95, 120, 95, 99)); // Genesect
    expect(baseStats(555, 1)).toEqual(s(105, 30, 105, 140, 105, 55)); // Darmanitan modo Daruma
  });

  test('una especie que no existe no tiene stats base', () => {
    expect(baseStats(0)).toBeNull();
    expect(baseStats(650)).toBeNull();
    expect(baseStats(1.5)).toBeNull();
  });

  test('el total suma las seis', () => {
    expect(baseStatsTotal(baseStats(160)!)).toBe(530);
  });
});
