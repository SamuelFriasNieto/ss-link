// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react';
import { afterEach, expect, test } from 'vitest';
import type { Sprite } from '../capabilities';
import { MonSprite } from './MonSprite';

afterEach(cleanup);

/** Un dibujo de 8×8 con esos puntos pintados. */
function sprite(...points: [x: number, y: number][]): Sprite {
  const rgba = new Uint8Array(8 * 8 * 4);
  for (const [x, y] of points) rgba[(y * 8 + x) * 4 + 3] = 255;
  return { width: 8, height: 8, rgba };
}
const moved = (s: Sprite, centered = true) => {
  const { container } = render(<MonSprite sprite={s} centered={centered} />);
  return container.querySelector('canvas')!.style.translate;
};

test('centrado: el dibujo, que en su lienzo cae abajo, se lleva al centro', () => {
  // Ocupa de x=2 a 5 (ya centrado) y de y=4 a 7: sube 2 de 8.
  expect(moved(sprite([2, 4], [5, 7]))).toBe('0% -25%');
});

test('centrado: solo puntos enteros, para que no se vea borroso', () => {
  // De y=5 a 7: le faltan 2,5 para el centro.
  expect(moved(sprite([0, 5], [7, 7]))).toBe('0% -25%');
});

test('dice cuánto mide el dibujo, para que no se deforme: los de 3DS no son cuadrados', () => {
  const { container } = render(<MonSprite sprite={{ width: 40, height: 30, rgba: new Uint8Array(40 * 30 * 4) }} />);
  const { style } = container.querySelector('canvas')!;
  expect([style.getPropertyValue('--sprite-width'), style.getPropertyValue('--sprite-height')]).toEqual(['40', '30']);
});

test('sin pedirlo, o si está vacío, no se mueve', () => {
  expect(moved(sprite([2, 4], [5, 7]), false)).toBe('');
  expect(moved(sprite())).toBe('0% 0%');
});
