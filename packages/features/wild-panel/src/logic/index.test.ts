import { CapabilityRegistry, EventBus, PortRegistry, UI_BRIDGE, unavailable, type CoreEvents, type SessionContext, type UiBridge, type Unavailable } from '@ss-link/core';
import { GAME_TEXT, POKEDEX, POSITION, WILD_ENCOUNTERS, type WildHere } from '@ss-link/family-pokemon';
import { expect, test } from 'vitest';
import type { WildPanelMessage } from '../messages';
import { wildPanelLogic } from './index';

const ROUTE_29: WildHere = { period: 'day', groups: [{ method: 'grass', mons: [{ species: 16, min: 2, max: 3, chance: 100, items: [] }] }] };

function setup({ place = true, pokedex }: { place?: boolean; pokedex?: { caught: number[]; seen: number[] } | 'unavailable' } = {}) {
  const posted: WildPanelMessage[] = [];
  const bridge: UiBridge = { channel: <M>() => ({ post: (m: M) => void posted.push(m as WildPanelMessage), on: () => ({ dispose() {} }) }) };
  const ports = new PortRegistry();
  ports.set(UI_BRIDGE, bridge);
  const events = new EventBus<CoreEvents>();
  const capabilities = new CapabilityRegistry();
  const state = { here: ROUTE_29 as WildHere | Unavailable, mapId: 35 };
  capabilities.provide(WILD_ENCOUNTERS, { here: () => state.here }, 'engine');
  capabilities.provide(POSITION, { read: () => ({ world: 'johto', mapId: state.mapId, x: 0, y: 0 }) }, 'engine');
  capabilities.provide(GAME_TEXT, { names: async () => null, ...(place ? { place: async (id: number) => (id === 35 ? 'Ruta 29' : null) } : {}) }, 'engine');
  const dex = typeof pokedex === 'object' ? { ...pokedex } : null;
  if (pokedex === 'unavailable') capabilities.provide(POKEDEX, { caught: () => unavailable('sin partida'), seen: () => unavailable('sin partida') }, 'engine');
  else if (dex) capabilities.provide(POKEDEX, { caught: () => new Set(dex.caught), seen: () => new Set(dex.seen) }, 'engine');
  const ctx: SessionContext = { rom: { sha1: 'x', header: { title: 'T', gameCode: 'IPGS' }, systemId: 'nds' }, match: null, capabilities, ports, events, memory: () => null };
  const active = wildPanelLogic.activate(ctx);
  const frames = async (n: number) => {
    for (let i = 0; i < n; i++) events.emit('frame', i + 1);
    await new Promise((r) => setTimeout(r, 0));
  };
  const last = () => posted.filter((m) => 'reason' in m || 'groups' in m).at(-1);
  return { state, frames, last, active, posted, dex };
}

test('cada 30 fotogramas manda los salvajes del mapa con el nombre del sitio', async () => {
  const { frames, last } = setup();
  await frames(30);
  await frames(30);
  expect(last()).toEqual({ ...ROUTE_29, place: 'Ruta 29', dex: null });
});

test('sin nombre del sitio (el motor no sabe), place null', async () => {
  const { frames, last } = setup({ place: false });
  await frames(30);
  expect(last()).toEqual({ ...ROUTE_29, place: null, dex: null });
});

test('sin mapa en marcha (un combate) sigue mandando los últimos salvajes; sin ninguno aún, el motivo', async () => {
  const { state, frames, last } = setup();
  state.here = unavailable('No hay mapa en marcha');
  await frames(30);
  expect(last()).toEqual({ reason: 'No hay mapa en marcha' });
  state.here = ROUTE_29;
  await frames(60);
  state.here = unavailable('No hay mapa en marcha');
  await frames(30);
  expect(last()).toMatchObject({ place: 'Ruta 29', groups: ROUTE_29.groups });
});

test('el nombre del sitio sigue al mapa', async () => {
  const { state, frames, last } = setup();
  await frames(60);
  state.mapId = 36;
  await frames(60);
  expect(last()).toMatchObject({ place: null });
});

test('al quitarla deja de mandar', async () => {
  const { frames, active, posted } = setup();
  active.dispose();
  await frames(60);
  expect(posted.filter((m) => 'groups' in m || 'reason' in m)).toEqual([]);
});

test('con la Pokédex, lo capturado y lo visto de las especies del mapa, y lo que se captura después', async () => {
  const { frames, last, dex } = setup({ pokedex: { caught: [16, 25], seen: [16, 19, 25, 152] } });
  await frames(30);
  expect(last()).toMatchObject({ dex: { caught: [16], seen: [16] } });
  dex!.caught = [];
  dex!.seen = [];
  await frames(30);
  expect(last()).toMatchObject({ dex: { caught: [], seen: [] } });
});

test('la Pokédex se relee también sin mapa en marcha (un combate): sale nada más capturar', async () => {
  const { state, frames, last, dex } = setup({ pokedex: { caught: [], seen: [16] } });
  await frames(30);
  state.here = unavailable('No hay mapa en marcha');
  dex!.caught = [16];
  await frames(30);
  expect(last()).toMatchObject({ groups: ROUTE_29.groups, dex: { caught: [16], seen: [16] } });
});

test('sin POKEDEX, o sin poder leerla, dex null', async () => {
  const { frames, last } = setup();
  await frames(30);
  expect(last()).toMatchObject({ dex: null });
  const other = setup({ pokedex: 'unavailable' });
  await other.frames(30);
  expect(other.last()).toMatchObject({ dex: null });
});
