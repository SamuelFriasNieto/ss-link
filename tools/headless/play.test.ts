import { expect, test } from 'vitest';
import { play } from './play';

test('un paso fallido libera la sesión y cierra el emulador antes de devolver el error', async () => {
  const calls: string[] = [];
  const emu = { unload: () => calls.push('unload') };
  const session = { dispose: () => calls.push('dispose') };
  await expect(
    play(
      emu,
      () => session,
      async () => {
        throw new Error('sin posición');
      },
    ),
  ).rejects.toThrow('sin posición');
  expect(calls).toEqual(['dispose', 'unload']);
});

test('si falla la carga de la partida también se cierra el emulador', async () => {
  const calls: string[] = [];
  await expect(
    play(
      { unload: () => calls.push('unload') },
      () => {
        throw new Error('partida inválida');
      },
      async () => {},
    ),
  ).rejects.toThrow('partida inválida');
  expect(calls).toEqual(['unload']);
});
