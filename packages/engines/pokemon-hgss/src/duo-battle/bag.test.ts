import { expect, test } from 'vitest';
import { BALL_SLOTS, addBalls } from './bag';

/** Un bolsillo de Balls: cada hueco, el objeto y cuántos. */
const pocket = (...slots: [number, number][]) => {
  const out = new Uint8Array(BALL_SLOTS * 4);
  const dv = new DataView(out.buffer);
  slots.forEach(([item, n], i) => {
    dv.setUint16(i * 4, item, true);
    dv.setUint16(i * 4 + 2, n, true);
  });
  return out;
};
const POKE = 4;
const GREAT = 3;
const MASTER = 1;

test('devolver suma a las que ya hay', () => {
  expect(addBalls(pocket([POKE, 5], [GREAT, 2]), POKE, 2)).toEqual(pocket([POKE, 7], [GREAT, 2]));
});

test('una que no había va al primer hueco libre', () => {
  expect(addBalls(pocket([POKE, 5]), MASTER, 1)).toEqual(pocket([POKE, 5], [MASTER, 1]));
});

test('quitar resta, y si se acaban el hueco desaparece y los demás se juntan', () => {
  expect(addBalls(pocket([POKE, 5], [GREAT, 2]), POKE, -1)).toEqual(pocket([POKE, 4], [GREAT, 2]));
  expect(addBalls(pocket([POKE, 1], [GREAT, 2]), POKE, -1)).toEqual(pocket([GREAT, 2]));
});

test('nunca menos de cero, ni más de 999', () => {
  expect(addBalls(pocket([POKE, 1]), POKE, -3)).toEqual(pocket());
  expect(addBalls(pocket([GREAT, 2]), POKE, -1)).toEqual(pocket([GREAT, 2]));
  expect(addBalls(pocket([POKE, 998]), POKE, 5)).toEqual(pocket([POKE, 999]));
});

test('sin hueco libre no se pierde lo que había', () => {
  const full = pocket(...Array.from({ length: BALL_SLOTS }, (_, i) => [i + 1, 1] as [number, number]));
  expect(addBalls(full, 500, 1)).toEqual(full);
});
