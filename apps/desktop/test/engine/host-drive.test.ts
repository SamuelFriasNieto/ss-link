import { expect, test } from 'vitest';
import { WINDOW_ORDERS, type FromEngine } from '../../src/engine/protocol';
import { PATH, setup } from './fakes';

const buttons = (b: number) => ({ buttons: b, pointer: { x: 0, y: 0, pressed: false } });

async function loaded(probe: (() => unknown) | null = () => 'lo que lee') {
  const s = setup({ probe: probe ?? undefined });
  await s.host.handle({ t: 'load', romPath: PATH });
  const driven = () => s.posted.filter((m): m is Extract<FromEngine, { t: 'driven' }> => m.t === 'driven');
  /** Avanza de fotograma en fotograma. */
  const frames = (n: number) => {
    for (let i = 0; i < n; i++) s.advance(1000 / 60);
  };
  return { ...s, driven, frames };
}

test('la ventana puede dar la orden', () => {
  expect(WINDOW_ORDERS.has('drive')).toBe(true);
});

test('pulsa exactamente los fotogramas pedidos, suelta y contesta con lo que lee', async () => {
  const s = await loaded();
  await s.host.handle({ t: 'drive', id: 7, frames: 3, state: buttons(8) });
  expect(s.emulator.inputs.at(-1)).toEqual(buttons(8));
  const before = s.emulator.frames;
  s.frames(2);
  expect(s.driven()).toEqual([]);
  s.frames(3);
  expect(s.emulator.inputs.at(-1)).toEqual(buttons(0));
  expect(s.driven()).toEqual([{ t: 'driven', id: 7, frame: before + 3, speed: { real: null, chosen: 1 }, game: 'lo que lee' }]);
});

test('acelerado, una tanda no se pasa de los fotogramas pedidos', async () => {
  const s = await loaded();
  await s.host.handle({ t: 'playback', speed: 5, normalSound: true });
  const seen: number[] = [];
  s.emulator.onRun = () => seen.push(s.emulator.inputs.at(-1)?.buttons ?? 0);
  await s.host.handle({ t: 'drive', id: 1, frames: 7, state: buttons(8) });
  s.frames(4);
  expect(seen.filter((b) => b === 8)).toHaveLength(7);
});

test('con cero fotogramas solo lee', async () => {
  const s = await loaded();
  const inputs = s.emulator.inputs.length;
  await s.host.handle({ t: 'drive', id: 2, frames: 0, state: buttons(8) });
  expect(s.driven()).toHaveLength(1);
  expect(s.emulator.inputs).toHaveLength(inputs);
});

test('lo que pulse la ventana mientras tanto espera a que acabe', async () => {
  const s = await loaded();
  await s.host.handle({ t: 'drive', id: 1, frames: 2, state: buttons(8) });
  await s.host.handle({ t: 'input', state: buttons(1) });
  expect(s.emulator.inputs.at(-1)).toEqual(buttons(8));
  s.frames(3);
  expect(s.emulator.inputs.at(-1)).toEqual(buttons(1));
});

test('de una en una, y con números que tengan sentido', async () => {
  const s = await loaded();
  await s.host.handle({ t: 'drive', id: 1, frames: 5, state: buttons(8) });
  await s.host.handle({ t: 'drive', id: 2, frames: 5, state: buttons(4) });
  await s.host.handle({ t: 'drive', id: 3, frames: -1, state: buttons(4) });
  expect(s.driven()).toEqual([
    { t: 'driven', id: 2, error: expect.stringMatching(/otra/) },
    { t: 'driven', id: 3, error: expect.stringMatching(/fotogramas/) },
  ]);
});

test('sin juego se dice, en vez de no contestar', async () => {
  const s = setup({ probe: () => null });
  await s.host.handle({ t: 'drive', id: 1, frames: 5, state: buttons(8) });
  expect(s.posted).toEqual([{ t: 'driven', id: 1, error: expect.stringMatching(/juego/) }]);
});

test('la versión publicada la ignora', async () => {
  const s = await loaded(null);
  const inputs = s.emulator.inputs.length;
  await s.host.handle({ t: 'drive', id: 1, frames: 5, state: buttons(8) });
  s.frames(10);
  expect(s.emulator.inputs).toHaveLength(inputs);
  expect(s.driven()).toEqual([]);
});
