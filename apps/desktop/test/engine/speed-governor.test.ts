import { describe, expect, test } from 'vitest';
import { SpeedGovernor } from '../../src/engine/speed-governor';

const FPS = 60;
/** Mide `n` veces un PC que tarda `ms` en emular cada fotograma. */
const measure = (g: SpeedGovernor, ms: number, n = 1) => {
  for (let i = 0; i < n; i++) g.measure(20, 20 * ms, FPS);
};
const chosen = (speed: number) => {
  const g = new SpeedGovernor();
  g.choose(speed);
  return g;
};

describe('SpeedGovernor: a qué velocidad mover el juego', () => {
  test('empieza a 1× y, al elegir otra, va a la elegida', () => {
    expect(new SpeedGovernor().target).toBe(1);
    expect(chosen(4).target).toBe(4);
  });

  test('si el PC llega de sobra, se queda en la elegida', () => {
    const g = chosen(4);
    measure(g, 2, 20); // da para 8,3×
    expect(g.target).toBe(4);
  });

  test('si no llega, baja a una entera que pueda mantener con margen: así cada imagen avanza lo mismo', () => {
    const g = chosen(5);
    measure(g, 3.7, 20); // da para 4,5×; con margen, 4,05
    expect(g.target).toBe(4);
    measure(g, 4.4, 20); // da para 3,8×
    expect(g.target).toBe(3);
  });

  test('vuelve a una elegida con decimales cuando puede', () => {
    const g = chosen(2.5);
    measure(g, 7, 20); // da para 2,4×
    expect(g.target).toBe(2);
    measure(g, 4, 20);
    expect(g.target).toBe(2.5);
  });

  test('justo en el límite entre dos, se queda en una', () => {
    const g = chosen(5);
    measure(g, 3.75, 20); // con margen, justo 4
    const seen = new Set<number>();
    for (let i = 0; i < 60; i++) {
      measure(g, i % 2 ? 3.65 : 3.85);
      seen.add(g.target);
    }
    expect(seen.size).toBe(1);
  });

  test('una medida mala suelta no hunde la velocidad', () => {
    const g = chosen(5);
    measure(g, 2, 20);
    measure(g, 4);
    expect(g.target).toBe(5);
  });

  test('con medidas que bailan un poco, no cambia a cada rato', () => {
    const g = chosen(5);
    measure(g, 5, 20);
    const seen = new Set<number>();
    for (let i = 0; i < 40; i++) {
      measure(g, i % 2 ? 4.9 : 5.1);
      seen.add(g.target);
    }
    expect(seen.size).toBe(1);
  });

  test('cuando el PC vuelve a ir bien, recupera la elegida', () => {
    const g = chosen(5);
    measure(g, 5, 20);
    measure(g, 2, 20);
    expect(g.target).toBe(5);
  });

  test('nunca baja de 1× por ir lento: a partir de ahí el juego va como antes', () => {
    const g = chosen(3);
    measure(g, 40, 20);
    expect(g.target).toBe(1);
  });

  test('a 1× o menos, siempre la elegida', () => {
    const g = chosen(0.5);
    measure(g, 100, 20);
    expect(g.target).toBe(0.5);
  });

  test('al bajar la elegida, se sigue al momento', () => {
    const g = chosen(5);
    measure(g, 5, 20);
    g.choose(2);
    expect(g.target).toBe(2);
  });

  test('al subirla con el PC ya medido, no se pasa de lo que aguanta', () => {
    const g = chosen(2);
    measure(g, 5, 20);
    g.choose(5);
    expect(g.target).toBeCloseTo(3, 5);
  });
});
