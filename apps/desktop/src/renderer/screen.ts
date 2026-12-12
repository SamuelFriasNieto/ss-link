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

/** Reparte la imagen del emulador: cada lienzo enseña su pantalla. Los que aún no existen se dejan. */
export function paintScreens(image: ImageData, screens: ScreenArea[], canvases: (HTMLCanvasElement | null)[]): void {
  screens.forEach((s, i) => canvases[i]?.getContext('2d')?.putImageData(image, -s.x, -s.y, s.x, s.y, s.width, s.height));
}
