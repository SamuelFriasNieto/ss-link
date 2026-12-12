// Dónde va cada pantalla de la consola dentro del hueco del juego (ADR 0020). El emulador no se entera: siempre da la
// misma imagen, y aquí se decide cómo se enseña.
import type { ScreenArea } from '@ss-link/core';

export interface Arrangement {
  direction: 'stacked' | 'side';
  /** Qué parte del total se lleva la pantalla principal (la de arriba, en DS), de 25 a 75. */
  split: number;
  /** La otra pantalla va primero. */
  swapped: boolean;
}

export interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

export const SPLIT = { min: 25, max: 75 } as const;
export const SIZE = { min: 50, max: 100 } as const;

export const PRESETS = [
  { id: 'stacked', label: 'Apiladas', direction: 'stacked', split: 50, swapped: false },
  { id: 'stacked-top', label: 'Apiladas, arriba mayor', direction: 'stacked', split: 65, swapped: false },
  { id: 'stacked-touch', label: 'Apiladas, táctil mayor', direction: 'stacked', split: 35, swapped: false },
  { id: 'side', label: 'Lado a lado', direction: 'side', split: 50, swapped: false },
  { id: 'side-top', label: 'Lado a lado, arriba mayor', direction: 'side', split: 65, swapped: false },
  { id: 'side-touch', label: 'Lado a lado, táctil mayor', direction: 'side', split: 35, swapped: false },
  { id: 'side-swapped', label: 'Lado a lado, táctil a la izquierda', direction: 'side', split: 50, swapped: true },
] as const satisfies readonly (Arrangement & { id: string; label: string })[];

export type PresetId = (typeof PRESETS)[number]['id'];

export function withPreset(id: PresetId): Arrangement {
  const { direction, split, swapped } = PRESETS.find((p) => p.id === id)!;
  return { direction, split, swapped };
}

/** El nombre que mejor describe una disposición, aunque el reparto no sea el de fábrica. */
export function presetOf({ direction, split, swapped }: Arrangement): PresetId {
  if (direction === 'side' && swapped) return 'side-swapped';
  if (split === 50) return direction;
  return split > 50 ? `${direction}-top` : `${direction}-touch`;
}

/** Cada pantalla pasa al hueco de la otra, con su tamaño. */
export const swap = (a: Arrangement): Arrangement => ({ ...a, split: 100 - a.split, swapped: !a.swapped });

/** Una caja por pantalla, en el orden de `screens`: pegadas, centradas, sin deformar y tan grandes como deje `size` (%). */
export function placeScreens(space: { width: number; height: number }, screens: ScreenArea[], a: Arrangement, size: number): Box[] {
  const two = screens.length === 2;
  const weight = (i: number) => (two ? (i === 0 ? a.split : 100 - a.split) / 100 : 1);
  const items = screens.map((s, i) => ({ i, width: s.width * weight(i), height: s.height * weight(i) }));
  if (two && a.swapped) items.reverse();

  const sum = (of: (b: { width: number; height: number }) => number) => items.reduce((n, b) => n + of(b), 0);
  const widest = (of: (b: { width: number; height: number }) => number) => Math.max(...items.map(of));
  const stacked = !two || a.direction === 'stacked';
  const total = stacked ? { width: widest((b) => b.width), height: sum((b) => b.height) } : { width: sum((b) => b.width), height: widest((b) => b.height) };
  const scale = Math.min(space.width / total.width, space.height / total.height) * (size / 100);

  const boxes: Box[] = [];
  let x = (space.width - total.width * scale) / 2;
  let y = (space.height - total.height * scale) / 2;
  for (const item of items) {
    const width = item.width * scale;
    const height = item.height * scale;
    const left = stacked ? (space.width - width) / 2 : x;
    const top = stacked ? y : (space.height - height) / 2;
    if (stacked) y += height;
    else x += width;
    boxes[item.i] = toPixels(left, top, width, height);
  }
  return boxes;
}

/** Se redondean los bordes, no el ancho: así dos pantallas pegadas siguen pegadas. */
function toPixels(left: number, top: number, width: number, height: number): Box {
  const [l, t] = [Math.round(left), Math.round(top)];
  return { left: l, top: t, width: Math.round(left + width) - l, height: Math.round(top + height) - t };
}
