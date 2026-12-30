// @vitest-environment jsdom
import { afterEach, expect, test } from 'vitest';
import { exposeDrive } from '../../src/renderer/drive';
import type { EngineClient } from '../../src/renderer/engine-client';

const state = { buttons: 8, pointer: { x: 0, y: 0, pressed: false } };

function client() {
  const sent: { id: number }[] = [];
  let answer: (m: unknown) => void = () => {};
  const fake = { send: (m: { id: number }) => sent.push(m), on: (_: string, cb: typeof answer) => ((answer = cb), { dispose: () => (answer = () => {}) }) };
  return { sent, answer: (m: unknown) => answer(m), engine: fake as unknown as EngineClient };
}
afterEach(() => delete window.sslinkDrive);

test('cada orden espera a su respuesta', async () => {
  const c = client();
  exposeDrive(c.engine);
  const [first, second] = [window.sslinkDrive!(3, state), window.sslinkDrive!(0, state)];
  expect(c.sent).toEqual([
    { t: 'drive', id: 1, frames: 3, state },
    { t: 'drive', id: 2, frames: 0, state },
  ]);
  c.answer({ t: 'driven', id: 2, error: 'no' });
  c.answer({ t: 'driven', id: 1, frame: 9 });
  expect(await first).toMatchObject({ frame: 9 });
  expect(await second).toMatchObject({ error: 'no' });
});

test('si el motor se va con una orden a medias, quien espera se entera', async () => {
  const drive = exposeDrive(client().engine);
  const pending = window.sslinkDrive!(3, state);
  drive.dispose();
  expect(await pending).toMatchObject({ error: expect.stringMatching(/juego/) });
});

test('al cambiar de motor se quita solo la suya', () => {
  const old = exposeDrive(client().engine);
  const fresh = exposeDrive(client().engine);
  old.dispose();
  expect(window.sslinkDrive).toBeDefined();
  fresh.dispose();
  expect(window.sslinkDrive).toBeUndefined();
});
