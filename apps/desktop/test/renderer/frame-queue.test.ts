import { expect, test } from 'vitest';
import { FrameQueue } from '../../src/renderer/frame-queue';

const queue = () => {
  const dropped: number[] = [];
  return { q: new FrameQueue<number>((f) => dropped.push(f)), dropped };
};

test('sale una por refresco, en orden, y si no hay ninguna se queda la anterior', () => {
  const { q } = queue();
  q.push(1);
  expect([q.next(), q.next()]).toEqual([1, null]);
});

test('si una llega tarde, la siguiente espera: se repite una vez y después cada refresco vuelve a tener la suya', () => {
  const { q, dropped } = queue();
  const shown: (number | null)[] = [];
  // Llegadas por refresco: la 3 llega tarde, a la vez que la 4; y la 6, también tarde.
  for (const arrive of [[1], [2], [], [3, 4], [5], [], [6, 7], [8]]) {
    arrive.forEach((f) => q.push(f));
    shown.push(q.next());
  }
  expect(shown).toEqual([1, 2, null, 3, 4, 5, 6, 7]);
  expect(dropped).toEqual([]);
});

test('no guarda más de dos: si se juntan, tira la más antigua y lo dice, para que el motor pueda seguir', () => {
  const { q, dropped } = queue();
  for (const f of [1, 2, 3, 4]) q.push(f);
  expect(dropped).toEqual([1, 2]);
  expect([q.next(), q.next(), q.next()]).toEqual([3, 4, null]);
});
