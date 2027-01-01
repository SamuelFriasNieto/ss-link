import { describe, expect, test } from 'vitest';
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

describe('un juego que dibuja 30 imágenes por segundo, en una pantalla de 60', () => {
  const REFRESH = 1000 / 60;
  const AFTER = 2 * REFRESH;
  /** Cada lista, las imágenes que llegan antes de ese refresco. Devuelve cuántos refrescos dura cada una en pantalla. */
  const lasts = (arrivals: number[][], most?: number) => {
    const { q, dropped } = queue(most);
    const held: number[] = [];
    arrivals.forEach((frames, i) => {
      frames.forEach((f) => q.push(f, AFTER));
      if (q.next(i * REFRESH) !== null) held.push(1);
      else if (held.length) held[held.length - 1]++;
    });
    return { held, dropped };
  };

  test('cada una dura dos refrescos, aunque la siguiente ya haya llegado', () => {
    // La 3 llega un refresco tarde y las demás a su hora: se nota una vez, y ya hay margen para la 5 y la 6.
    const { held } = lasts([[1], [], [2], [], [], [3], [4], [], [], [5], [], [6], [7], [], [8], []]);
    expect(held).toEqual([2, 3, 2, 2, 2, 2, 2, 1]);
  });

  /** La primera, puntual; las demás, con `late` refrescos de retraso. Cada una llega en el refresco que le toca. */
  const steady = (images: number, late: (n: number) => number) => {
    const arrivals: number[][] = Array.from({ length: images * 2 + 4 }, () => []);
    for (let n = 0; n < images; n++) arrivals[n * 2 + late(n)]!.push(n);
    return lasts(arrivals, TOUCH_WAITING).held.slice(0, -1);
  };

  test('la reserva que lleva dos segundos sin hacer falta se devuelve: sería retraso en los controles', () => {
    // Solo la 3 llega tarde, dos refrescos: desde ella, cada una espera dos de más.
    const held = steady(200, (n) => (n === 3 ? 2 : 0));
    expect(held.slice(0, 60)).toEqual([2, 2, 4, ...Array(57).fill(2)]);
    expect(held.filter((n) => n === 1)).toHaveLength(2); // los dos que sobraban, de uno en uno
    expect(held.slice(-60)).toEqual(Array(60).fill(2));
  });

  test('la reserva que aún hace falta se queda', () => {
    const held = steady(200, (n) => (n % 40 === 3 ? 1 : 0)); // una tarde cada poco más de un segundo
    expect(held.filter((n) => n !== 2)).toEqual([3]);
  });

  test('si se juntan más de las que caben, no se tira ninguna: salen antes', () => {
    const { held, dropped } = lasts([[1], [], [], [], [], [], [2, 3, 4], [], [], [], []], TOUCH_WAITING);
    expect(held.slice(0, 2)).toEqual([6, 1]);
    expect(dropped).toEqual([]);
  });
});

describe('una pantalla que no va al compás del juego', () => {
  /** Un juego de `fps` imágenes en una pantalla de `hz`; la 3 llega `late` milisegundos tarde. Lo que dura cada una, en refrescos. */
  const play = (fps: number, hz: number, { images = 600, late = 0, most = TOUCH_WAITING } = {}) => {
    const { q, dropped } = queue(most);
    const held: number[] = [];
    let sent = 0;
    for (let i = 0; held.length < images; i++) {
      const at = (i * 1000) / hz;
      while ((sent * 1000) / fps + (sent === 3 ? late : 0) <= at + 1e-6) q.push(sent++, 1000 / fps);
      if (q.next(at) !== null) held.push(1);
      else if (held.length) held[held.length - 1]++;
    }
    return { held: held.slice(0, -1), dropped };
  };

  test.each([
    [90, [1, 2]],
    [144, [2, 3]],
    [165, [2, 3]],
  ])('60 imágenes por segundo a %i Hz: salen todas, y cada una dura lo que más se acerca', (hz, near) => {
    for (const late of [0, 15]) {
      const { held, dropped } = play(60, hz, { late });
      expect(dropped).toEqual([]);
      // Si una llegó tarde, al rato se devuelve un refresco de la reserva: esa vez, una dura menos.
      expect(held.slice(10).filter((n) => !near.includes(n)).length).toBeLessThanOrEqual(late ? 1 : 0);
      expect(held.slice(10).reduce((sum, n) => sum + n, 0) / (held.length - 10)).toBeCloseTo(hz / 60, 1);
    }
  });

  test('lo que dice cada imagen no cuadra justo con los refrescos, y la diferencia no se va juntando', () => {
    // La 3DS va a 59,83 fotogramas por segundo, pero en una pantalla de 60 el motor hace uno por refresco.
    for (const after of [(2 * 1000) / 59.83, (2 * 1000) / 60.2]) {
      const { q, dropped } = queue(TOUCH_WAITING);
      const shownAt: number[] = [];
      for (let i = 0; i < 4000; i++) {
        if (i % 2 === 0) q.push(i, after);
        if (q.next((i * 1000) / 60) !== null) shownAt.push(i);
      }
      expect(shownAt).toEqual(Array.from({ length: 2000 }, (_, n) => n * 2));
      expect(dropped).toEqual([]);
    }
  });
});

test('si el juego ha estado parado, la siguiente imagen no espera', () => {
  const { q } = queue();
  q.push(1, 1000 / 60);
  q.next(0);
  q.push(2, 5000); // en pausa, o un juego que no dibuja si no se mueve nada
  expect(q.next(100)).toBe(2);
});
