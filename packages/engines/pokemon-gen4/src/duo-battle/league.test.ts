import { describe, expect, test } from 'vitest';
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
    expect(seatOf([trainer])).toBe(seat);
  });

  test('el Lance de la Guarida del Dragón, otro entrenador o dos a la vez no son la Liga', () => {
    expect(seatOf([733])).toBeUndefined();
    expect(seatOf([51])).toBeUndefined();
    expect(seatOf([245, 247])).toBeUndefined();
    expect(seatOf([])).toBeUndefined();
  });
});

describe('lo que le queda por delante a una partida en la Liga (ADR 0057)', () => {
  /** Las marcas de los vencidos en este intento: Mento 0xE4, Koga 0xE5, Bruno 0xE6 y Karen 0xE7. */
  const beaten = (...flags: number[]) => (flag: number) => flags.includes(flag);
  const ALL = ['league-will', 'league-koga', 'league-bruno', 'league-karen', 'league-lance'];

  test('en la entrada (300) o en la sala de Mento sin vencerle, todos', () => {
    expect(aheadOf(300, beaten())).toEqual(ALL);
    expect(aheadOf(301, beaten())).toEqual(ALL);
  });

  test('los vencidos en este intento ya no están por delante; Lance, que no tiene marca, sí hasta salir al Salón', () => {
    expect(aheadOf(302, beaten(0xe4))).toEqual(['league-koga', 'league-bruno', 'league-karen', 'league-lance']);
    expect(aheadOf(305, beaten(0xe4, 0xe5, 0xe6, 0xe7))).toEqual(['league-lance']);
  });

  test('fuera de la Liga, en el Salón de la Fama o sin saber dónde está, ninguno', () => {
    expect(aheadOf(306, beaten())).toEqual([]);
    expect(aheadOf(299, beaten())).toEqual([]);
    expect(aheadOf(null, beaten())).toEqual([]);
  });
});
