// El muelle con el que las ventanas cambian de sitio entre capítulos.
import type { Rect } from './layout';

const PARTS = ['x', 'y', 'w', 'h'] as const;
const STIFFNESS = 150;
const DAMPING = 23;
/** En cuántos pasos se parte un fotograma: uno solo, si el fotograma es lento, haría saltar el muelle. */
const STEPS = 3;

export interface Motion {
  at: Rect;
  speed: Rect;
}

export const rest = (at: Rect): Motion => ({ at: { ...at }, speed: { x: 0, y: 0, w: 0, h: 0 } });

/** Acerca `motion` a `to` lo que toca en `dt` segundos. */
export function springTo(motion: Motion, to: Rect, dt: number): void {
  const { at, speed } = motion;
  const step = dt / STEPS;
  for (const p of PARTS) {
    for (let i = 0; i < STEPS; i++) {
      speed[p] += (STIFFNESS * (to[p] - at[p]) - DAMPING * speed[p]) * step;
      at[p] += speed[p] * step;
    }
    if (Math.abs(to[p] - at[p]) < 0.2 && Math.abs(speed[p]) < 3) {
      at[p] = to[p];
      speed[p] = 0;
    }
  }
}
