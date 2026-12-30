import {
  CapabilityRegistry,
  EventBus,
  PortRegistry,
  UI_BRIDGE,
  unavailable,
  type CoreEvents,
  type SessionContext,
  type UiBridge,
  type Unavailable,
} from '@ss-link/core';
import { GAME_TEXT, POKEDEX, POSITION, WILD_ENCOUNTERS, type WildArea, type WildExtra, type WildHere } from '@ss-link/family-pokemon';
import { describe, expect, test } from 'vitest';
import type { WildPanelMessage } from '../messages';
import { wildPanelLogic } from './index';

const ROUTE_29: WildHere = { period: 'day', groups: [{ method: 'grass', mons: [{ species: 16, min: 2, max: 3, chance: 100, items: [] }] }] };

function setup({
  place = true,
  pokedex,
  all,
  extras,
}: {
  extras?: readonly WildExtra[];
  all?: () => Promise<WildArea[] | null>;
  place?: boolean;
  pokedex?: { caught: number[]; seen: number[] } | 'unavailable';
} = {}) {
  const posted: WildPanelMessage[] = [];
  const listeners: ((m: WildPanelMessage) => void)[] = [];
  const bridge: UiBridge = {
    channel: <M>() => ({ post: (m: M) => void posted.push(m as WildPanelMessage), on: (cb) => (listeners.push(cb as never), { dispose() {} }) }),
  };
  const ports = new PortRegistry();
  ports.set(UI_BRIDGE, bridge);
  const events = new EventBus<CoreEvents>();
  const capabilities = new CapabilityRegistry();
  const state = { here: ROUTE_29 as WildHere | Unavailable, mapId: 35 };
  capabilities.provide(WILD_ENCOUNTERS, { here: () => state.here, ...(all ? { all } : {}), ...(extras && { extras }) }, 'engine');
  capabilities.provide(POSITION, { read: () => ({ world: 'johto', mapId: state.mapId, x: 0, y: 0 }) }, 'engine');
  capabilities.provide(GAME_TEXT, { names: async () => null, ...(place ? { place: async (id: number) => (id === 35 ? 'Ruta 29' : null) } : {}) }, 'engine');
  const dex = typeof pokedex === 'object' ? { ...pokedex } : null;
  if (pokedex === 'unavailable') capabilities.provide(POKEDEX, { caught: () => unavailable('sin partida'), seen: () => unavailable('sin partida') }, 'engine');
  else if (dex) capabilities.provide(POKEDEX, { caught: () => new Set(dex.caught), seen: () => new Set(dex.seen) }, 'engine');
  const ctx: SessionContext = {
    locale: 'es',
    rom: { sha1: 'x', header: { title: 'T', gameCode: 'IPGS' }, systemId: 'nds' },
    match: null,
    capabilities,
    ports,
    events,
    memory: () => null,
  };
  const active = wildPanelLogic.activate(ctx);
  const frames = async (n: number) => {
    for (let i = 0; i < n; i++) events.emit('frame', i + 1);
    await new Promise((r) => setTimeout(r, 0));
  };
  const last = () => posted.filter((m) => 'reason' in m || 'groups' in m).at(-1);
  const ask = async (m: WildPanelMessage) => {
    listeners.forEach((l) => l(m));
    await new Promise((r) => setTimeout(r, 0));
  };
  return { ask, state, frames, last, active, posted, dex };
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

describe('el buscador', () => {
  const AREAS: WildArea[] = [
    { mapId: 35, groups: ROUTE_29.groups },
    { mapId: 36, groups: [{ method: 'surf', mons: [{ species: 72, min: 5, max: 9, chance: 100, items: [] }] }] },
  ];
  const areasOf = (posted: WildPanelMessage[]) => posted.filter((m) => 'areas' in m);

  test('dice si el motor sabe buscar', async () => {
    const without = setup();
    await without.frames(30);
    expect(without.last()).not.toHaveProperty('search');
    const { frames, last } = setup({ all: async () => AREAS });
    await frames(30);
    expect(last()).toMatchObject({ search: true });
  });

  test('al pedirlos, los de todos los mapas con el nombre de cada sitio', async () => {
    const { ask, posted } = setup({ all: async () => AREAS });
    expect(areasOf(posted)).toEqual([]);
    await ask({ t: 'areas' });
    expect(areasOf(posted)).toEqual([
      {
        t: 'areas',
        areas: [
          { place: 'Ruta 29', groups: AREAS[0].groups },
          { place: null, groups: AREAS[1].groups },
        ],
      },
    ]);
  });

  test('sin poder leerlos, o sin que el motor sepa, null', async () => {
    for (const all of [undefined, async () => null, async () => Promise.reject(new Error('x'))]) {
      const { ask, posted } = setup({ all });
      await ask({ t: 'areas' });
      expect(areasOf(posted)).toEqual([{ t: 'areas', areas: null }]);
    }
  });

  test('desde que se piden, la Pokédex dice también lo de sus especies', async () => {
    const { ask, frames, last } = setup({ all: async () => AREAS, pokedex: { caught: [72], seen: [16, 72, 99] } });
    await frames(30);
    expect(last()).toMatchObject({ dex: { caught: [], seen: [16] } });
    await ask({ t: 'areas' });
    await frames(30);
    expect(last()).toMatchObject({ dex: { caught: [72], seen: [16, 72] } });
  });
});

test('contesta lo que aprende por nivel una especie (ADR 0066)', async () => {
  const { ask, posted } = setup();
  await ask({ t: 'learnset', species: 16, form: 0 });
  expect(posted).toContainEqual({ t: 'learnset', species: 16, form: 0, moves: null });
});

test('lee en el fotograma 8 de cada 30, no a la vez que los demás paneles', async () => {
  const { frames, posted } = setup();
  await frames(0);
  const before = posted.length;
  await frames(7);
  expect(posted).toHaveLength(before);
  await frames(8);
  expect(posted).toHaveLength(before + 1);
});

test('con casillas que decir, manda dónde está el jugador; y lo que tiene el juego de lo que hay que pedir', async () => {
  const { state, frames, last } = setup({ extras: ['tiles', 'roaming'] });
  await frames(30);
  expect(last()).toMatchObject({ extras: ['tiles', 'roaming'] });
  expect(last()).not.toHaveProperty('at');
  state.here = { period: null, groups: [{ method: 'any-rod', variant: 'special-tiles', tiles: [{ x: 1, y: 2 }], mons: [] }] };
  await frames(30);
  expect(last()).toMatchObject({ at: { x: 0, y: 0 } });
});
