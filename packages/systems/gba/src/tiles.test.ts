import { expect, test } from 'vitest';
import { drawTiles, rgb15 } from './tiles';

test('los colores de 15 bits, el rojo en los bits bajos', () => {
  expect([0x001f, 0x03e0, 0x7c00, 0x7fff, 0x0010].map(rgb15)).toEqual([
    [255, 0, 0],
    [0, 255, 0],
    [0, 0, 255],
    [255, 255, 255],
    [132, 0, 0],
  ]);
});

test('las baldosas, de izquierda a derecha y de arriba abajo; el color 0 no se pinta', () => {
  const tiles = new Uint8Array(4 * 32);
  const put = (tile: number, x: number, y: number, color: number) => (tiles[tile * 32 + y * 4 + (x >> 1)] |= color << ((x & 1) * 4));
  put(0, 1, 0, 1);
  put(1, 0, 2, 2);
  put(2, 7, 7, 1);
  const colors = Array.from({ length: 16 }, (_, i) => [i, i, i] as const);
  const rgba = drawTiles(tiles, colors, 16);
  const painted = Array.from({ length: 256 }, (_, i) => i)
    .filter((i) => rgba[i * 4 + 3])
    .map((i) => [i % 16, Math.floor(i / 16), rgba[i * 4]]);
  expect(rgba).toHaveLength(16 * 16 * 4);
  expect(painted).toEqual([
    [1, 0, 1],
    [8, 2, 2],
    [7, 15, 1],
  ]);
});
