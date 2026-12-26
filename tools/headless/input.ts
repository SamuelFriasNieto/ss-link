import { JOYPAD } from '@ss-link/adapter-libretro-desktop';
import type { InputState } from '@ss-link/core';

/** Lo que recibe la consola con esos botones y, si se toca, ese punto de la pantalla de abajo (256 × 192). */
export function inputState(buttons: readonly string[], touch?: readonly [number, number]): InputState {
  return {
    buttons: buttons.reduce((m, b) => m | (1 << JOYPAD[b as keyof typeof JOYPAD]), 0),
    // El puntero de libretro recorre las dos pantallas juntas, una encima de otra.
    pointer: touch ? { x: Math.round((touch[0] / 256) * 0xfffe - 0x7fff), y: Math.round(((touch[1] + 192) / 384) * 0xfffe - 0x7fff), pressed: true } : { x: 0, y: 0, pressed: false },
  };
}
