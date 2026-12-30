import type { ScreenArea } from '@ss-link/core';

/** Pinta un fotograma y lo confirma siempre al motor, aunque pintar falle: si no, el motor dejaría de enviar. */
export function showFrame(
  frame: { rgba: ArrayBuffer; width: number; height: number },
  paint: (rgba: Uint8ClampedArray<ArrayBuffer>, width: number, height: number) => void,
  ack: () => void,
): void {
  try {
    paint(new Uint8ClampedArray(frame.rgba), frame.width, frame.height);
  } catch (err) {
    console.error('No se pudo pintar el fotograma:', err);
  } finally {
    ack();
  }
}

/** Cuánto mide la imagen completa que da el emulador, con todas las pantallas. */
export const frameSize = (screens: ScreenArea[]) => ({
  width: Math.max(...screens.map((s) => s.x + s.width)),
  height: Math.max(...screens.map((s) => s.y + s.height)),
});

/** Cuántas veces la resolución de la consola tiene esta imagen (ADR 0070). Las pantallas se declaran en píxeles de la consola. */
export const scaleOf = (image: { width: number }, screens: ScreenArea[]) => Math.max(1, Math.round(image.width / frameSize(screens).width));

/** La misma pantalla, en píxeles de una imagen `scale` veces más grande. */
export const scaled = (s: ScreenArea, scale: number): ScreenArea => ({
  ...s,
  x: s.x * scale,
  y: s.y * scale,
  width: s.width * scale,
  height: s.height * scale,
});

/** Reparte la imagen del emulador: cada lienzo enseña su pantalla y mide lo que ella. Los que aún no existen se dejan. */
export function paintScreens(image: ImageData, screens: ScreenArea[], canvases: (HTMLCanvasElement | null)[]): void {
  const scale = scaleOf(image, screens);
  screens.forEach((screen, i) => {
    const canvas = canvases[i];
    if (!canvas) return;
    const s = scaled(screen, scale);
    if (canvas.width !== s.width) canvas.width = s.width; // ponerlo, aunque sea igual, borra el lienzo
    if (canvas.height !== s.height) canvas.height = s.height;
    canvas.getContext('2d')?.putImageData(image, -s.x, -s.y, s.x, s.y, s.width, s.height);
  });
}
