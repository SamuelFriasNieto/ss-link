import { expect, test, vi } from 'vitest';
import { Closing } from '../../src/main/closing';

function setup() {
  let finish!: () => void;
  let fail!: (err: Error) => void;
  const stop = vi.fn(() => new Promise<void>((res, rej) => ([finish, fail] = [res, rej])));
  return { stop, closing: new Closing(stop, () => 'es'), finish: () => finish(), fail: () => fail(new Error('el motor no responde')) };
}

test('la ventana no puede cerrarse hasta que el motor ha guardado y parado', async () => {
  const { closing, finish } = setup();
  expect(closing.done).toBe(false);
  const end = closing.shutdown();
  expect(closing.done).toBe(false); // un segundo clic en la X mientras guarda no la cierra a medias
  finish();
  await end;
  expect(closing.done).toBe(true);
});

test('pedirlo varias veces (la X dos veces, o la X y «Reiniciar ahora») para el motor una sola vez', async () => {
  const { closing, stop, finish } = setup();
  const both = Promise.all([closing.shutdown(), closing.shutdown()]);
  finish();
  await both;
  expect(stop).toHaveBeenCalledOnce();
});

test('si parar el motor falla, la ventana se puede cerrar igual', async () => {
  const error = vi.spyOn(console, 'error').mockImplementation(() => {});
  const { closing, fail } = setup();
  const end = closing.shutdown();
  fail();
  await end;
  expect(closing.done).toBe(true);
  error.mockRestore();
});

test('un cambio rechazado no cierra la ventana ni impide cerrar después', async () => {
  const stop = vi.fn(async (changing?: boolean) => {
    if (changing) throw Error('combate');
  });
  const closing = new Closing(stop, () => 'es');
  await expect(closing.changeGame()).rejects.toThrow('combate');
  expect(closing.done).toBe(false);
  await closing.shutdown();
  expect(closing.done).toBe(true);
});
