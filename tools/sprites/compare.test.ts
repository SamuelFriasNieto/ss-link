import { expect, test } from 'vitest';
import { findSprite } from './compare';

/** Una imagen de `w`×`h` de un color, con esos píxeles de otro. */
function picture(w: number, h: number, back: number[], dots: [number, number, number[]][]) {
  const rgba = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) rgba.set(back, i * 4);
  for (const [x, y, c] of dots) rgba.set(c, (y * w + x) * 4);
  return { width: w, height: h, rgba };
}
const CLEAR = [0, 0, 0, 0];
const RED = [255, 0, 0, 255];
const BLUE = [0, 0, 255, 255];
const WHITE = [255, 255, 255, 255];
const sprite = picture(3, 3, CLEAR, [
  [0, 0, RED],
  [2, 1, BLUE],
]);

test('encuentra el sprite en la imagen, sin mirar lo transparente', () => {
  expect(
    findSprite(
      picture(10, 8, WHITE, [
        [4, 2, RED],
        [6, 3, BLUE],
      ]),
      sprite,
    ),
  ).toEqual({ x: 4, y: 2, missed: 0, visible: 2 });
});

test('admite la diferencia de redondeo entre los 5 bits de la DS y los 8 de la imagen', () => {
  expect(
    findSprite(
      picture(10, 8, WHITE, [
        [4, 2, [248, 0, 4, 255]],
        [6, 3, BLUE],
      ]),
      sprite,
    ),
  ).toMatchObject({ missed: 0 });
});

test('si no está entero, dice cuántos píxeles fallan en el mejor sitio', () => {
  expect(findSprite(picture(10, 8, WHITE, [[4, 2, RED]]), sprite)).toMatchObject({ missed: 1, visible: 2 });
});
