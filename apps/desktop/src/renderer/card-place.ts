// Dónde va la tarjeta de los detalles (ADR 0022): encima del hueco del juego, sin moverlo, y nunca sobre la pantalla táctil.
import type { PlacedScreen } from '@ss-link/core';
import type { Box } from './screen-layout';

const WIDTH = 320;
/** Más estrecha que esto, no caben la tabla de la ficha ni los nombres. */
const MIN_WIDTH = 260;
/** Con menos de esto no se lee: mejor taparle un trozo a la otra pantalla. */
const MIN_HEIGHT = 150;
const GAP = 8;

/** El sitio más grande que puede ocupar. `band`: es la franja ancha y baja de debajo de las pantallas. */
export interface CardPlace extends Box {
  band: boolean;
}

/**
 * Con las pantallas en fila, a lo ancho debajo de ellas, si cabe. Si no, estrecha y pegada a un lado, donde la táctil le deje
 * más alto; a igualdad, a la derecha.
 */
export function placeCard(space: { width: number; height: number }, screens: readonly PlacedScreen[]): CardPlace {
  const touch = screens.find((s) => s.area.touch);
  const other = screens.find((s) => !s.area.touch);
  const inRow = touch && other && (touch.left >= other.left + other.width || other.left >= touch.left + touch.width);
  const bottom = Math.max(0, ...screens.map((s) => s.top + s.height)) + GAP;
  if (inRow && space.height - bottom >= MIN_HEIGHT) return { left: 0, top: bottom, width: space.width, height: space.height - bottom, band: true };

  const width = Math.min(WIDTH, space.width);
  const best = [true, false].flatMap((right): CardPlace[] => {
    const column = (top: number, end: number, w = width) => ({ left: right ? space.width - w : 0, top, width: w, height: Math.max(0, end - top), band: false });
    // Lo que queda libre entre la táctil y este borde.
    const beside = !touch ? space.width : (right ? space.width - touch.left - touch.width : touch.left) - GAP;
    if (!touch || beside >= MIN_WIDTH) return [column(0, space.height, Math.min(width, beside))];
    return [column(0, touch.top - GAP), column(Math.min(space.height, touch.top + touch.height + GAP), space.height)];
  });
  return best.reduce((a, b) => (b.height > a.height ? b : a));
}
