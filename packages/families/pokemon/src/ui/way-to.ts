import type { Locale } from '@ss-link/core';
import { texts } from '../texts';

/** Una casilla, en las coordenadas de `POSITION`. */
export interface Tile {
  x: number;
  y: number;
}

/** Cuántos pasos hay, sin contar con las paredes. */
export const stepsTo = (from: Tile, to: Tile): number => Math.abs(to.x - from.x) + Math.abs(to.y - from.y);

/** Desde la derecha y en el sentido del reloj: en el mapa, la `y` crece hacia abajo. */
const WAYS = ['right', 'downRight', 'down', 'downLeft', 'left', 'upLeft', 'up', 'upRight'] as const;

/** A cuántos pasos y hacia dónde queda una casilla, en palabras. */
export function wayTo(locale: Locale, from: Tile, to: Tile): string {
  const t = texts[locale].wayTo;
  const steps = stepsTo(from, to);
  if (steps === 0) return t.here;
  const turn = Math.round(Math.atan2(to.y - from.y, to.x - from.x) / (Math.PI / 4));
  return t.steps(steps, t.ways[WAYS[(turn + 8) % 8]]);
}
