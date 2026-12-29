// El juego se ha atascado al cargar la partida, y el motor sabe repararla (ADR 0077).
import { type EnginePlugin, SAVE_REPAIR } from '@ss-link/core';
import { gen4Engine } from '@ss-link/engine-pokemon-gen4';
import { expect, test } from 'vitest';
import { PATH, setup } from './fakes';

const SAV = 'saves/juego.sav';
const BAK = 'saves/juego.sav.reparada.bak';
const bad = new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8]);
const good = new Uint8Array([1, 2, 9, 9, 5, 6, 7, 8]);

async function start({ fixed = good as Uint8Array | null, stuck = true } = {}) {
  const game = { stuck };
  const engine: EnginePlugin = {
    ...gen4Engine,
    activate(ctx, match) {
      const active = gen4Engine.activate(ctx, match);
      ctx.capabilities.provide(SAVE_REPAIR, { about: 'Es un fallo del juego', stuck: () => game.stuck, repair: () => fixed }, 'engine');
      return active;
    },
  };
  const s = setup({ engines: [engine] });
  s.storage.data.set(SAV, bad);
  await s.host.handle({ t: 'load', romPath: PATH });
  s.advance(100);
  const of = (t: string) => s.posted.filter((m) => m.t === t);
  return { ...s, game, of, repair: () => s.host.handle({ t: 'repair' }) };
}

test('avisa una vez al atascarse y otra al dejar de estarlo', async () => {
  const s = await start({ stuck: false });
  s.advance(100);
  expect(s.of('stuck')).toEqual([]);
  s.game.stuck = true;
  s.advance(100);
  s.advance(100);
  expect(s.of('stuck')).toEqual([{ t: 'stuck', about: 'Es un fallo del juego' }]);
  s.game.stuck = false;
  s.advance(100);
  expect(s.of('stuck').at(-1)).toEqual({ t: 'stuck', about: null });
});

test('copia la partida, escribe la reparada y ya no deja que el juego la cambie', async () => {
  const s = await start();
  await s.repair();
  expect(s.storage.puts).toEqual([BAK, SAV]);
  expect(s.storage.data.get(BAK)).toEqual(bad);
  expect(s.storage.data.get(SAV)).toEqual(good);
  expect(s.of('repaired')).toEqual([{ t: 'repaired', ok: true }]);
  const frames = s.emulator.frames;
  s.emulator.save.fill(7);
  s.advance(6000);
  expect(s.emulator.frames).toBe(frames); // el juego espera a que se vuelva a abrir
  await s.host.handle({ t: 'stop', changing: true });
  expect(s.storage.data.get(SAV)).toEqual(good);
});

test('una segunda orden no vuelve a tocar nada: la copia sigue siendo la original', async () => {
  const s = await start();
  await Promise.all([s.repair(), s.repair()]);
  expect(s.storage.puts).toEqual([BAK, SAV]);
});

test('sin que esté atascado no hace nada: la ventana no decide', async () => {
  const s = await start();
  s.game.stuck = false;
  await s.repair();
  expect(s.storage.puts).toEqual([]);
  expect(s.of('repaired')).toMatchObject([{ ok: false }]);
});

test('una partida que no se sabe reparar se queda como está, y el juego sigue', async () => {
  const s = await start({ fixed: null });
  await s.repair();
  expect(s.storage.puts).toEqual([]);
  expect(s.of('repaired')).toMatchObject([{ ok: false, text: expect.stringContaining('no se ha tocado') as string }]);
  const frames = s.emulator.frames;
  s.advance(100);
  expect(s.emulator.frames).toBeGreaterThan(frames);
});

test.each([BAK, SAV])('si no se puede escribir %s, lo dice y se puede volver a pedir', async (broken) => {
  const s = await start();
  const put = s.storage.put.bind(s.storage);
  s.storage.put = async (key, data) => {
    if (key === broken) throw new Error('disco lleno');
    return put(key, data);
  };
  await s.repair();
  expect(s.storage.data.get(SAV)).toEqual(bad);
  expect(s.of('repaired')).toMatchObject([{ ok: false, text: expect.stringContaining('disco lleno') as string }]);
  s.storage.put = put;
  await s.repair();
  expect(s.storage.data.get(SAV)).toEqual(good);
  expect(s.storage.data.get(BAK)).toEqual(bad);
});

test('tras reparar, cargar un estado no pone el juego otra vez en marcha: lo guardado en él se perdería', async () => {
  const s = await start();
  await s.host.handle({ t: 'state', action: 'save', slot: 1 });
  await s.repair();
  const frames = s.emulator.frames;
  await s.host.handle({ t: 'state', action: 'load', slot: 1 });
  s.advance(100);
  expect(s.emulator.frames).toBe(frames);
});
