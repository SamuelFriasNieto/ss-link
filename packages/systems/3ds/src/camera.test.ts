import { describe, expect, test } from 'vitest';
import { project } from './camera';

/** Mira hacia -Z desde el origen, con la mitad del ángulo a 45°. */
const AHEAD = [0.6, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, -1, 0, 0, -1, 0];

describe('project: dónde sale un punto en la pantalla de arriba', () => {
  test('delante, en el centro; a un lado y arriba, donde toca', () => {
    expect(project(AHEAD, [0, 0, -10])).toEqual({ x: 200, y: 120 });
    expect(project(AHEAD, [5, 5, -10])).toEqual({ x: 260, y: 60 });
  });

  test('fuera de la pantalla dice hacia dónde', () => {
    expect(project(AHEAD, [100, 0, -10])!.x).toBeGreaterThan(400);
  });

  test('detrás de la cámara, o con una cámara que no cuadra, nada', () => {
    expect(project(AHEAD, [0, 0, 10])).toBeNull();
    expect(project(new Array<number>(16).fill(0), [0, 0, -10])).toBeNull();
    expect(
      project(
        AHEAD.map(() => NaN),
        [0, 0, -10],
      ),
    ).toBeNull();
    expect(project([1, 2], [0, 0, -10])).toBeNull();
  });
});
