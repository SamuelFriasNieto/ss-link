import { ndsSystem } from '@ss-link/system-nds';
import { n3dsSystem } from '@ss-link/system-3ds';
import { expect, test } from 'vitest';
import { inputState } from './input';

/** El punto de la imagen al que va el puntero, como lo entiende un núcleo: de -0x7fff a 0x7fff en cada eje. */
const pixel = ({ pointer }: ReturnType<typeof inputState>, width: number, height: number) =>
  [((pointer.x + 0x7fff) / 0xfffe) * width, ((pointer.y + 0x7fff) / 0xfffe) * height].map(Math.round);

test('sin decir la consola, toca la pantalla de abajo de la DS, igual que con ella', () => {
  expect(pixel(inputState([], [128, 96]), 256, 384)).toEqual([128, 288]);
  expect(inputState([], [200, 7], ndsSystem.screens)).toEqual(inputState([], [200, 7]));
});

test('en la 3DS, la táctil va centrada bajo la otra', () => {
  expect(pixel(inputState([], [0, 0], n3dsSystem.screens), 400, 480)).toEqual([40, 240]);
  expect(pixel(inputState([], [160, 120], n3dsSystem.screens), 400, 480)).toEqual([200, 360]);
});
