import { describe, expect, test } from 'vitest';
import { isHealthy, maxPp } from './party-care';

test('los PP máximos: cada Más PP suma un quinto de los base, sin decimales', () => {
  expect([0, 1, 2, 3].map((ups) => maxPp(35, ups))).toEqual([35, 42, 49, 56]);
  expect([0, 1, 2, 3].map((ups) => maxPp(5, ups))).toEqual([5, 6, 7, 8]);
  expect(maxPp(1, 3)).toBe(1);
});

describe('en plena forma: nada que curar', () => {
  const fine = {
    egg: false,
    hp: 20,
    maxHp: 20,
    status: 0,
    moves: [
      { id: 33, pp: 35, ppUps: 0 },
      { id: 75, pp: 35, ppUps: 2 },
    ],
  };
  const base = (id: number) => ({ 33: 35, 75: 25 })[id] ?? null;
  test('con todos los PS, sin estado y con los PP al máximo', () => expect(isHealthy(fine, base)).toBe(true));
  test('sin todos los PS, no', () => expect(isHealthy({ ...fine, hp: 19 }, base)).toBe(false));
  test('envenenado, no', () => expect(isHealthy({ ...fine, status: 8 }, base)).toBe(false));
  test('con un PP gastado, no', () => expect(isHealthy({ ...fine, moves: [fine.moves[0], { id: 75, pp: 34, ppUps: 2 }] }, base)).toBe(false));
  test('si no se saben los PP de un movimiento, no se puede decir que sí', () => expect(isHealthy(fine, () => null)).toBe(false));
  test('pide los PP base de todos sus movimientos aunque ya se sepa que no: si hay que leerlos, que estén tras la cura', () => {
    const asked: number[] = [];
    isHealthy({ ...fine, hp: 1 }, (id) => (asked.push(id), null));
    expect(asked).toEqual([33, 75]);
  });
  test('un huevo no se cura: siempre lo está', () => expect(isHealthy({ ...fine, egg: true, hp: 0 }, () => null)).toBe(true));
});
