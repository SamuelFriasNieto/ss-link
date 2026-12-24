import { expect, test } from 'vitest';
import { rest, springTo } from '../src/live/spring';

const from = { x: 0, y: 0, w: 400, h: 300 };
const to = { x: 300, y: 120, w: 350, h: 500 };

/** Cuántos fotogramas tarda en quedarse quieto, y por dónde pasa. */
function run(dt: number, frames: number) {
  const m = rest(from);
  const path = [];
  for (let i = 0; i < frames; i++) {
    springTo(m, to, dt);
    path.push({ ...m.at });
  }
  return { m, path };
}

test('llega a su sitio en menos de un segundo y se queda clavado', () => {
  const { m } = run(1 / 60, 60);
  expect(m.at).toEqual(to);
  expect(m.speed).toEqual({ x: 0, y: 0, w: 0, h: 0 });
});

test('casi no se pasa de largo', () => {
  const { path } = run(1 / 60, 60);
  expect(Math.max(...path.map((p) => p.x))).toBeLessThan(to.x * 1.02);
});

test('aguanta fotogramas lentos sin dispararse', () => {
  const { m, path } = run(0.05, 40);
  expect(m.at).toEqual(to);
  for (const p of path) expect(p.x).toBeLessThan(to.x * 1.1);
});

test('parte de una copia: mover la ventana no cambia de dónde salió', () => {
  const start = { ...from };
  const m = rest(start);
  springTo(m, to, 1 / 60);
  expect(start).toEqual(from);
});
