// Lo que el motor cuenta para las estadísticas (ADR 0079): situaciones raras, y los errores que ya enseña al jugador.
import { type EnginePlugin, noop, SAVE_REPAIR } from '@ss-link/core';
import { gen4Engine } from '@ss-link/engine-pokemon-gen4';
import { afterEach, expect, test, vi } from 'vitest';
import { PATH, setup } from './fakes';

afterEach(() => vi.restoreAllMocks());

const load = (s: ReturnType<typeof setup>) => s.host.handle({ t: 'load', romPath: PATH });

test('cuenta cada funcionalidad que no está en este juego', async () => {
  const feature = (id: string, requiresPorts: { id: string }[] = []) => ({
    kind: 'feature' as const,
    id,
    name: id,
    requires: [],
    requiresPorts,
    activate: () => noop,
  });
  const s = setup({ features: [feature('esta'), feature('falta', [{ id: 'ninguno' }])] });
  await load(s);
  expect(s.problems).toEqual([['feature_unavailable', { feature: 'falta' }]]);
});

test('cuenta una partida atascada, y que no se ha sabido reparar', async () => {
  const engine: EnginePlugin = {
    ...gen4Engine,
    activate(ctx, match) {
      const active = gen4Engine.activate(ctx, match);
      ctx.capabilities.provide(SAVE_REPAIR, { about: 'x', stuck: () => true, repair: () => null }, 'engine');
      return active;
    },
  };
  const s = setup({ engines: [engine] });
  await load(s);
  s.advance(100);
  expect(s.problems).toContainEqual(['save_stuck']);
  s.storage.data.set('saves/juego.sav', new Uint8Array(8));
  await s.host.handle({ t: 'repair' });
  expect(s.problems).toContainEqual(['save_not_repaired']);
});

test('cuenta una partida que el emulador no acepta', async () => {
  const s = setup();
  s.storage.data.set('saves/juego.sav', new Uint8Array(8));
  s.emulator.writeSaveRam = () => false;
  await load(s);
  expect(s.problems).toEqual([['save_rejected']]);
});

test('cuenta un estado que el emulador no acepta', async () => {
  const s = setup();
  await load(s);
  await s.host.handle({ t: 'state', action: 'save', slot: 1 });
  s.emulator.rejectsNextState = true;
  await s.host.handle({ t: 'state', action: 'load', slot: 1 });
  expect(s.problems).toEqual([['state_rejected']]);
});

test('si no se puede cargar el juego, el error también va al registro', async () => {
  const error = vi.spyOn(console, 'error').mockImplementation(() => {});
  const s = setup();
  const broken = new Error('sin memoria');
  s.emulator.load = () => {
    throw broken;
  };
  await load(s);
  expect(error).toHaveBeenCalledWith(expect.any(String), broken);
});

test('si no se puede guardar la partida, también', async () => {
  const error = vi.spyOn(console, 'error').mockImplementation(() => {});
  const s = setup();
  await load(s);
  const full = new Error('disco lleno');
  s.storage.put = () => Promise.reject(full);
  s.emulator.save.fill(7);
  s.advance(6000);
  await vi.waitFor(() => expect(error).toHaveBeenCalledWith(expect.any(String), full));
});
