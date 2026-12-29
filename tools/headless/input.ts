import { JOYPAD } from '@ss-link/adapter-libretro-desktop';
import type { InputState, ScreenArea } from '@ss-link/core';
import { ndsSystem } from '@ss-link/system-nds';

/** Lo que recibe la consola con esos botones y, si se toca, ese punto de su pantalla táctil, en los píxeles de ella. */
export function inputState(buttons: readonly string[], touch?: readonly [number, number], screens: readonly ScreenArea[] = ndsSystem.screens): InputState {
  return {
    buttons: buttons.reduce((m, b) => m | (1 << JOYPAD[b as keyof typeof JOYPAD]), 0),
    pointer: touch ? { ...pointerAt(touch, screens), pressed: true } : { x: 0, y: 0, pressed: false },
  };
}

/** El puntero de libretro recorre la imagen entera, con todas las pantallas. */
function pointerAt([x, y]: readonly [number, number], screens: readonly ScreenArea[]) {
  const area = screens.find((s) => s.touch);
  if (!area) throw new Error('Esta consola no tiene pantalla táctil');
  const across = (at: number, size: number) => Math.round((at / size) * 0xfffe - 0x7fff);
  return {
    x: across(area.x + x, Math.max(...screens.map((s) => s.x + s.width))),
    y: across(area.y + y, Math.max(...screens.map((s) => s.y + s.height))),
  };
}
