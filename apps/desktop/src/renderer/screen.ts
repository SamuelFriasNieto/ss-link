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
