import { describe, expect, test } from 'vitest';
import { LEAGUE as DP_LEAGUE } from '../games/dp/league';
import { LEAGUE } from '../games/hgss/league';
import { LEAGUE as PT_LEAGUE } from '../games/pt/league';
import { aheadOf, seatOf } from './league';

describe('los miembros de la Liga (ADR 0057)', () => {
  test.each([
    [245, 'league-will'],
    [702, 'league-will'],
    [247, 'league-koga'],
    [703, 'league-koga'],
    [418, 'league-bruno'],
    [704, 'league-bruno'],
    [246, 'league-karen'],
    [705, 'league-karen'],
    [244, 'league-lance'],
    [701, 'league-lance'],
  ])('el entrenador %i es %s, con su equipo normal o el de revancha', (trainer, seat) => {
    expect(seatOf(LEAGUE, [trainer])).toBe(seat);
  });

  test('el Lance de la Guarida del Dragón, otro entrenador o dos a la vez no son la Liga', () => {
    expect(seatOf(LEAGUE, [733])).toBeUndefined();
    expect(seatOf(LEAGUE, [51])).toBeUndefined();
    expect(seatOf(LEAGUE, [245, 247])).toBeUndefined();
    expect(seatOf(LEAGUE, [])).toBeUndefined();
  });
});

describe('lo que le queda por delante a una partida en la Liga (ADR 0057)', () => {
  /** Las marcas de los vencidos en este intento: Mento 0xE4, Koga 0xE5, Bruno 0xE6 y Karen 0xE7. */
  const beaten =
    (...flags: number[]) =>
    (flag: number) =>
      flags.includes(flag);
  const ALL = ['league-will', 'league-koga', 'league-bruno', 'league-karen', 'league-lance'];

  test('en la entrada (300) o en la sala de Mento sin vencerle, todos', () => {
    expect(aheadOf(LEAGUE, 300, beaten())).toEqual(ALL);
    expect(aheadOf(LEAGUE, 301, beaten())).toEqual(ALL);
  });

  test('los vencidos en este intento ya no están por delante; Lance, que no tiene marca, sí hasta salir al Salón', () => {
    expect(aheadOf(LEAGUE, 302, beaten(0xe4))).toEqual(['league-koga', 'league-bruno', 'league-karen', 'league-lance']);
    expect(aheadOf(LEAGUE, 305, beaten(0xe4, 0xe5, 0xe6, 0xe7))).toEqual(['league-lance']);
  });

  test('fuera de la Liga, en el Salón de la Fama o sin saber dónde está, ninguno', () => {
    expect(aheadOf(LEAGUE, 306, beaten())).toEqual([]);
    expect(aheadOf(LEAGUE, 299, beaten())).toEqual([]);
    expect(aheadOf(LEAGUE, null, beaten())).toEqual([]);
  });
});

describe('la Liga de Platino (ADR 0057)', () => {
  const beaten =
    (...flags: number[]) =>
    (flag: number) =>
      flags.includes(flag);
  const ALL = ['league-aaron', 'league-bertha', 'league-flint', 'league-lucian', 'league-cynthia'];

  test.each([
    [261, 866, 'league-aaron'],
    [262, 867, 'league-bertha'],
    [263, 868, 'league-flint'],
    [264, 869, 'league-lucian'],
    [267, 870, 'league-cynthia'],
  ])('los entrenadores %i y %i (revancha) son %s', (normal, rematch, seat) => {
    expect([seatOf(PT_LEAGUE, [normal]), seatOf(PT_LEAGUE, [rematch])]).toEqual([seat, seat]);
  });

  test('desde el Centro de la entrada (175) hasta la sala de Cintia (185), con los ascensores, los que quedan por vencer', () => {
    expect(aheadOf(PT_LEAGUE, 175, beaten())).toEqual(ALL);
    expect(aheadOf(PT_LEAGUE, 178, beaten(176))).toEqual(ALL.slice(1));
    expect(aheadOf(PT_LEAGUE, 185, beaten(176, 177, 178, 179))).toEqual(['league-cynthia']);
  });

  test('en otro intento, Cintia vuelve a estar por delante: nadie borra su marca (180)', () => {
    expect(aheadOf(PT_LEAGUE, 175, beaten(180))).toEqual(ALL);
  });

  test('fuera de la Liga o camino del Salón de la Fama, ninguno', () => {
    for (const map of [174, 186, 187, null]) expect(aheadOf(PT_LEAGUE, map, beaten())).toEqual([]);
  });
});

describe('la Liga de Diamante (#274)', () => {
  test('las salas y las marcas de Platino, sin revanchas: sus números no existen aquí', () => {
    expect([261, 262, 263, 264, 267].map((trainer) => seatOf(DP_LEAGUE, [trainer]))).toEqual([
      'league-aaron',
      'league-bertha',
      'league-flint',
      'league-lucian',
      'league-cynthia',
    ]);
    expect(seatOf(DP_LEAGUE, [866])).toBeUndefined();
    expect(aheadOf(DP_LEAGUE, 179, (flag) => flag === 176)).toEqual(['league-bertha', 'league-flint', 'league-lucian', 'league-cynthia']);
    for (const map of [174, 186]) expect(aheadOf(DP_LEAGUE, map, () => false)).toEqual([]);
  });
});
