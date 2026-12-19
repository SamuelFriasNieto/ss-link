import { describe, expect, test } from 'vitest';
import { seatOf } from './league';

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
