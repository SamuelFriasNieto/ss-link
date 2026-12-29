// El joystick en la ventana: el stick izquierdo del mando o las teclas que hacen de él (ADR 0076).
import { JOYPAD } from './controls';

/** Hacia dónde está empujado, de -1 a 1 en cada eje. Como en la API Gamepad: a la derecha y abajo, positivo. */
export interface Stick {
  x: number;
  y: number;
}
export const STICK_AT_REST: Stick = { x: 0, y: 0 };

/** Cuánto hay que inclinar un stick (de 0 a 1) para que cuente como una dirección. */
export const DEAD_ZONE = 0.5;

/** Las direcciones de la cruceta a las que equivale, como máscara libretro. */
export function crossOf({ x, y }: Stick): number {
  let buttons = 0;
  if (x <= -DEAD_ZONE) buttons |= 1 << JOYPAD.LEFT;
  if (x >= DEAD_ZONE) buttons |= 1 << JOYPAD.RIGHT;
  if (y <= -DEAD_ZONE) buttons |= 1 << JOYPAD.UP;
  if (y >= DEAD_ZONE) buttons |= 1 << JOYPAD.DOWN;
  return buttons;
}
