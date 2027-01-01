import { expect, test } from 'vitest';
import { FrameQueue } from '../../src/renderer/frame-queue';

const queue = () => {
  const dropped: (number | null)[] = [];
  return { q: new FrameQueue<number>((f) => dropped.push(f)), dropped };
};
/** Lo que se ve en cada refresco, si en cada uno llega eso. `R`: la misma imagen otra vez. */
const R = 'repetida';
const watch = (arrivals: (number | typeof R)[][]) => {
  const { q, dropped } = queue();
  let on: number | null = null;
  const seen = arrivals.map((arrive) => {
    for (const f of arrive) {
      if (f === R) q.repeat();
      else q.push(f);
    }
    return (on = q.next() ?? on);
  });
  return { seen, dropped };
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

test('una repetida guarda su turno: en un juego a 30 por segundo, un retraso tampoco se nota después del primero', () => {
  // La 2 llega tarde, a la vez que su repetida; y la 4, también.
  const { seen, dropped } = watch([[1], [R], [], [2, R], [3], [R], [], [4, R], [5], [R]]);
  expect(seen).toEqual([1, 1, 1, 2, 2, 3, 3, 4, 4, 5]);
  expect(dropped).toEqual([null, null, null, null]); // hay que confirmarlas igual, o el motor dejaría de mandar
});

test('si se juntan demasiadas, no se tira una imagen nueva habiendo detrás una que solo la repite', () => {
  const { seen, dropped } = watch([[1, R, 2], [], []]);
  expect(seen).toEqual([1, 2, 2]);
  expect(dropped).toEqual([null]);
});
