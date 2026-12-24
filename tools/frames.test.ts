import { expect, test } from 'vitest';
import { runFrames } from './frames';

test('solo dibuja el último fotograma de la tanda, que es el que puede salir en una captura', () => {
  const drawn: boolean[] = [];
  const emu = { runFrame: (draw = true) => void drawn.push(draw) };
  runFrames(emu, 3);
  runFrames(emu, 0);
  runFrames(emu, 1);
  expect(drawn).toEqual([false, false, true, true]);
});
