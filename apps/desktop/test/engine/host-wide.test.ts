import { WIDE_VIEW, type EnginePlugin } from '@ss-link/core';
import { expect, test } from 'vitest';
import { WINDOW_ORDERS, type FromEngine, type WideRatio } from '../../src/engine/protocol';
import { PATH, setup } from './fakes';

/** Un juego que sabe enseñar más mundo; `onMap`: si ahora está en el mapa. */
async function loaded({ offers = true } = {}) {
  const asked: (number | null)[] = [];
  const state = { onMap: true };
  const engine: EnginePlugin = {
    kind: 'engine',
    id: 'prueba',
    name: 'Prueba',
    systemId: 'nds',
    familyId: 'pokemon',
    games: [],
    identify: () => ({ engineId: 'prueba', gameId: 'prueba', versionId: null, label: 'Prueba', level: 'exact' }),
    activate: (ctx) => {
      if (offers) ctx.capabilities.provide(WIDE_VIEW, { apply: (ratio) => (asked.push(ratio), state.onMap ? ratio : null) }, 'engine');
      return { dispose() {} };
    },
  };
  const s = setup({ engines: [engine] });
  await s.host.handle({ t: 'load', romPath: PATH });
  const of = <T extends FromEngine['t']>(t: T) => s.posted.filter((m): m is Extract<FromEngine, { t: T }> => m.t === t);
  const frame = () => {
    s.advance(17);
    return of('frame').at(-1);
  };
  return { ...s, asked, state, of, frame };
}

test('la ventana puede dar la orden, y sabe si el juego puede', async () => {
  expect(WINDOW_ORDERS.has('wide')).toBe(true);
  expect((await loaded()).of('session')[0].canWiden).toBe(true);
  expect((await loaded({ offers: false })).of('session')[0].canWiden).toBe(false);
});

test('de fábrica no se pide, y cada imagen dice que es la de siempre', async () => {
  const { frame, asked } = await loaded();
  expect(frame()).toMatchObject({ wide: null });
  expect(asked).toEqual([null]);
});

test('elegida, se pide antes de cada fotograma, y cada imagen dice la proporción que lleva', async () => {
  const { host, frame, state, asked } = await loaded();
  await host.handle({ t: 'wide', ratio: '16:9' });
  expect(frame()).toMatchObject({ wide: 16 / 9 });
  expect(asked.at(-1)).toBe(16 / 9);
  state.onMap = false;
  expect(frame()).toMatchObject({ wide: null });
  await host.handle({ t: 'wide', ratio: null });
  frame();
  expect(asked.at(-1)).toBeNull();
});

test('una imagen que espera conserva su proporción, aunque después se repita y ya se haya elegido otra', async () => {
  const { host, emulator, of, pass, clock } = await loaded();
  /** Un refresco de una pantalla de 144 Hz. */
  const refresh = () => (pass(1000 / 144), host.handle({ t: 'refresh', at: clock() }));
  const nextFrame = async () => {
    for (const was = emulator.frames; emulator.frames === was;) await refresh();
  };
  while (of('frame').length < 3) await nextFrame(); // sin confirmarlas: la siguiente tiene que esperar
  await host.handle({ t: 'wide', ratio: '16:9' });
  await nextFrame();
  const waiting = emulator.frames;
  await host.handle({ t: 'wide', ratio: null });
  emulator.repeats = () => true;
  await nextFrame();
  expect(of('frame')).toHaveLength(3);
  await host.handle({ t: 'frame-ack' });
  await refresh();
  const sent = of('frame').at(-1)!;
  expect([new Uint8Array(sent.rgba)[0], sent.wide]).toEqual([waiting, 16 / 9]);
});

test.each([['21:9'], ['toString'], [1.6], [undefined]])('una proporción que no existe (%s) no cambia nada', async (ratio) => {
  const { host, frame } = await loaded();
  await host.handle({ t: 'wide', ratio: '16:10' });
  await host.handle({ t: 'wide', ratio: ratio as WideRatio });
  expect(frame()).toMatchObject({ wide: 1.6 });
});

test('con un juego que no sabe, no pasa nada', async () => {
  const { host, frame } = await loaded({ offers: false });
  await host.handle({ t: 'wide', ratio: '16:9' });
  expect(frame()).toMatchObject({ wide: null });
});
