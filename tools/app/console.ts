import { systemFor, type ScreenArea } from '@ss-link/core';
import { n3dsSystem } from '@ss-link/system-3ds';
import { ndsSystem } from '@ss-link/system-nds';

/** Las pantallas de la consola de esa ROM, para saber qué se toca. */
export function screensOf(rom: string): readonly ScreenArea[] {
  const system = systemFor(rom, { systems: [ndsSystem, n3dsSystem] });
  if (!system) throw new Error(`No sé de qué consola es ${rom}`);
  return system.screens;
}

/** Lo que mide su pantalla táctil, si tiene. */
export function touchSize(screens: readonly ScreenArea[]): [number, number] | undefined {
  const touch = screens.find((s) => s.touch);
  return touch && [touch.width, touch.height];
}
