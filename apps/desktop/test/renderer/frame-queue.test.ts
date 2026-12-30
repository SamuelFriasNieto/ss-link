import { expect, test } from 'vitest';
import { FrameQueue, TOUCH_WAITING } from '../../src/renderer/frame-queue';

const queue = (most?: number) => {
  const dropped: number[] = [];
  return { q: new FrameQueue<number>((f) => dropped.push(f), most), dropped };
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

test('en un móvil guarda una más, y así aguanta un retraso de dos refrescos seguidos', () => {
  // La 3 tarda dos refrescos de más y llega con la 4 y la 5; después pasa lo mismo con la 7.
  const arrivals = [[1], [2], [], [], [3, 4, 5], [6], [], [], [7, 8, 9], [10]];
  const play = (most?: number) => {
    const { q, dropped } = queue(most);
    const shown = arrivals.map((frames) => {
      frames.forEach((f) => q.push(f));
      return q.next();
    });
    return { shown, dropped };
  };
  expect(play(TOUCH_WAITING)).toEqual({ shown: [1, 2, null, null, 3, 4, 5, 6, 7, 8], dropped: [] });
  expect(play()).toEqual({ shown: [1, 2, null, null, 4, 5, 6, null, 8, 9], dropped: [3, 7] });
});
