import { describe, expect, test } from 'vitest';
import { SpeedGovernor } from '../../src/engine/speed-governor';

const FPS = 60;
/** Media de una medida. */
const WINDOW = 500;

/** Un motor en un PC que tarda `cost` ms en cada fotograma: cada medida emula lo que pide la velocidad, o lo que le dé tiempo. */
function pc(cost: number) {
  const g = new SpeedGovernor();
  const s = {
    g,
    cost,
    /** Pasan `n` medidas. Devuelve a qué velocidad se ha movido el juego en cada una. */
    run(n: number) {
      const seen: number[] = [];
      for (let i = 0; i < n; i++) {
        seen.push(g.target);
        const frames = Math.min((WINDOW / 1000) * FPS * g.target, WINDOW / s.cost);
        g.measure({ ms: WINDOW, frames, busyMs: frames * s.cost }, FPS);
      }
      return seen;
    },
  };
  return s;
}
const playing = (speed: number, cost: number) => {
  const s = pc(cost);
  s.g.choose(speed);
  return s;
};
const changes = (seen: number[]) => seen.filter((v, i) => i > 0 && v !== seen[i - 1]).length;

describe('SpeedGovernor: a qué velocidad mover el juego', () => {
  test('empieza a 1× y, al elegir otra, va a la elegida', () => {
    expect(new SpeedGovernor().target).toBe(1);
    expect(playing(4, 2).g.target).toBe(4);
  });

  test('mientras el juego llegue, no se toca, aunque el PC vaya muy justo', () => {
    const s = playing(4, 4.1); // a 4× tocan 4,17 ms por fotograma
    expect(changes(s.run(200))).toBe(0);
    expect(s.g.target).toBe(4);
  });

  test('lo que costaba a 1× no cuenta al acelerar: ahí el procesador va más despacio', () => {
    const s = playing(1, 5);
    s.run(20);
    s.cost = 4;
    s.g.choose(4);
    expect(changes(s.run(50))).toBe(0);
    expect(s.g.target).toBe(4);
  });

  test('si no llega, en segundo y medio baja a la mayor entera que sí: así cada imagen avanza lo mismo', () => {
    const s = playing(5, 3.8); // da para 4,4×
    s.run(3);
    expect(s.g.target).toBe(4);
    const slower = playing(5, 6); // 2,8×
    slower.run(3);
    expect(slower.g.target).toBe(2);
  });

  test('un tirón suelto (cargar una zona, un combate que empieza) no la cambia', () => {
    const s = playing(4, 3);
    s.run(10);
    s.cost = 12;
    s.run(2); // a caballo entre dos medidas
    s.cost = 3;
    expect(changes(s.run(20))).toBe(0);
    expect(s.g.target).toBe(4);
  });

  test('al bajar cuenta la mejor de las malas: un tirón en medio no dice lo que aguanta el PC', () => {
    const s = playing(5, 4.8); // 3,5×
    s.run(1);
    s.cost = 16;
    s.run(1);
    s.run(1);
    expect(s.g.target).toBe(3);
  });

  test('cuando el PC vuelve a ir bien, recupera la elegida en unos segundos', () => {
    const s = playing(4, 3);
    s.cost = 8; // otro programa se come el procesador
    s.run(4);
    expect(s.g.target).toBe(2);
    s.cost = 3;
    s.run(12);
    expect(s.g.target).toBe(4);
  });

  test('vuelve a una elegida con decimales', () => {
    const s = playing(2.5, 7.5); // 2,2×
    s.run(3);
    expect(s.g.target).toBe(2);
    s.cost = 4;
    s.run(5);
    expect(s.g.target).toBe(2.5);
  });

  test('no sube a una que ya se sabe que no aguanta', () => {
    const s = playing(5, 5); // 3,3×
    s.run(3);
    expect(changes(s.run(200))).toBe(0);
    expect(s.g.target).toBe(3);
  });

  test('si lo intenta y no puede, cada vez espera más: no cambia a cada rato', () => {
    const s = playing(4, 5);
    s.run(3);
    expect(s.g.target).toBe(3);
    // A 3× parece que cabría a 4×, pero al subir cuesta más.
    const seen: number[] = [];
    for (let i = 0; i < 240; i++) {
      s.cost = s.g.target === 4 ? 4.6 : 4;
      seen.push(...s.run(1));
    }
    expect(changes(seen)).toBeGreaterThan(0); // lo intenta
    expect(changes(seen)).toBeLessThanOrEqual(12); // en dos minutos, seis veces como mucho
  });

  test('nunca baja de 1× por ir lento: a partir de ahí el juego va como pueda', () => {
    const s = playing(3, 40);
    s.run(20);
    expect(s.g.target).toBe(1);
  });

  test('a 1× o menos, siempre la elegida', () => {
    for (const speed of [0.5, 1]) {
      const s = playing(speed, 100);
      s.run(20);
      expect(s.g.target).toBe(speed);
    }
  });

  test('al cambiar la elegida se sigue al momento, y se prueba aunque antes no llegara', () => {
    const s = playing(5, 5);
    s.run(4);
    s.g.choose(2);
    expect(s.g.target).toBe(2);
    s.g.choose(4);
    expect(s.g.target).toBe(4);
  });

  test('una medida sin tiempo o sin fotogramas no cambia nada', () => {
    const s = playing(4, 3);
    for (let i = 0; i < 5; i++) s.g.measure({ ms: 0, frames: 0, busyMs: 0 }, FPS);
    expect(s.g.target).toBe(4);
  });
});
