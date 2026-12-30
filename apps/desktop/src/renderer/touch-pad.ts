// Los botones en pantalla, para jugar donde se toca con el dedo: dónde van y qué se está pulsando. Los pinta `TouchPad.tsx`.
import { JOYPAD } from './controls';
import type { Box } from './screen-layout';

/** `auto`: donde el puntero principal es un dedo (un móvil, una tableta). */
export const TOUCH_PAD_MODES = ['auto', 'on', 'off'] as const;
export type TouchPadMode = (typeof TOUCH_PAD_MODES)[number];

/** Lo que ocupan, en píxeles: el alto de la botonera entera y el ancho de cada mitad. Es lo que miden en `style.css`. */
export const PAD = { below: 186, side: 144 } as const;

export type PadPlace = 'below' | 'sides';

/** Dónde van los botones en ese hueco, y lo que queda para las pantallas: no se tapan, porque la de abajo también se toca. */
export function roomBesidePad({ width, height }: { width: number; height: number }): { pad: PadPlace; room: Box } {
  if (height > width) return { pad: 'below', room: { left: 0, top: 0, width, height: Math.max(0, height - PAD.below) } };
  return { pad: 'sides', room: { left: PAD.side, top: 0, width: Math.max(0, width - 2 * PAD.side), height } };
}

/** Menos que esto, de 0 a 1 desde el centro, no es ninguna dirección. */
const CENTER = 0.2;
/** Tangente de 22,5°: cada diagonal ocupa lo mismo que cada dirección recta. */
const DIAGONAL = Math.SQRT2 - 1;

/** Las direcciones de la cruceta, como máscara libretro, con el dedo ahí: de -1 a 1 en cada eje, a la derecha y abajo positivo. */
export function directionsAt(x: number, y: number): number {
  const [far, near] = [Math.max(Math.abs(x), Math.abs(y)), Math.min(Math.abs(x), Math.abs(y))];
  if (far < CENTER) return 0;
  const both = near > far * DIAGONAL;
  let buttons = 0;
  if (both || Math.abs(x) === far) buttons |= 1 << (x < 0 ? JOYPAD.LEFT : JOYPAD.RIGHT);
  if (both || Math.abs(y) === far) buttons |= 1 << (y < 0 ? JOYPAD.UP : JOYPAD.DOWN);
  return buttons;
}
