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
import { GAME_TEXT, MAP_ITEMS, type MapItem, POSITION } from '@ss-link/family-pokemon';
import { expect, test } from 'vitest';
import type { ItemPanelMessage } from '../messages';
import { itemPanelLogic } from './index';

const POTION: MapItem = { kind: 'ball', item: 17, count: 1, taken: false, x: 40, y: 12 };

function setup() {
  const posted: ItemPanelMessage[] = [];
  const listeners: ((m: ItemPanelMessage) => void)[] = [];
  const bridge: UiBridge = {
    channel: <M>() => ({ post: (m: M) => void posted.push(m as ItemPanelMessage), on: (cb) => (listeners.push(cb as never), { dispose() {} }) }),
  };
  const ports = new PortRegistry();
  ports.set(UI_BRIDGE, bridge);
  const events = new EventBus<CoreEvents>();
  const capabilities = new CapabilityRegistry();
  const state = { here: [POTION] as MapItem[] | Unavailable, mapId: 36 as number | null, x: 41, y: 20 };
  capabilities.provide(MAP_ITEMS, { here: () => state.here }, 'engine');
  capabilities.provide(
    POSITION,
    { read: () => (state.mapId === null ? unavailable('Sin partida') : { world: 'johto', mapId: state.mapId, x: state.x, y: state.y }) },
    'engine',
  );
  capabilities.provide(GAME_TEXT, { names: async () => null, place: async (id: number) => (id === 36 ? 'Ruta 32' : null) }, 'engine');
  const ctx: SessionContext = {
    locale: 'es',
    rom: { sha1: 'x', header: { title: 'T', gameCode: 'IPGS' }, systemId: 'nds' },
    match: null,
    capabilities,
    ports,
    events,
    memory: () => null,
  };
  const active = itemPanelLogic.activate(ctx);
  const frames = async (n: number) => {
    for (let i = 0; i < n; i++) events.emit('frame', i + 1);
    await new Promise((r) => setTimeout(r, 0));
  };
  const sent = () => posted.filter((m) => 'reason' in m || 'place' in m);
  return { state, frames, sent, last: () => sent().at(-1), active, posted, ask: (m: ItemPanelMessage) => listeners.forEach((l) => l(m)) };
}

test('cada 30 fotogramas manda los objetos del mapa, con el nombre del sitio y dónde está el jugador', async () => {
  const { frames, last } = setup();
  await frames(30);
  await frames(30);
  expect(last()).toEqual({ items: [POTION], place: 'Ruta 32', at: { x: 41, y: 20 } });
});

test('al coger uno, la siguiente vez sale cogido', async () => {
  const { state, frames, last } = setup();
  await frames(30);
  state.here = [{ ...POTION, taken: true }];
  await frames(30);
  expect(last()).toMatchObject({ items: [{ taken: true }] });
});

test('sin mapa en marcha sigue mandando los últimos; sin ninguno aún, el motivo', async () => {
  const { state, frames, last } = setup();
  state.here = unavailable('No hay mapa en marcha');
  await frames(30);
  expect(last()).toEqual({ reason: 'No hay mapa en marcha' });
  state.here = [POTION];
  await frames(60);
  state.here = unavailable('No hay mapa en marcha');
  await frames(30);
  expect(last()).toMatchObject({ place: 'Ruta 32', items: [POTION] });
});

test('mientras se leen los de otro mapa, los anteriores van sin casilla: no se mide entre mapas', async () => {
  const { state, frames, last } = setup();
  await frames(30);
  state.here = unavailable('Leyendo los objetos del mapa');
  state.mapId = 37;
  await frames(30);
  expect(last()).toEqual({ items: [POTION], place: 'Ruta 32', at: null });
});

test('si los de otro mapa no llegan en un par de segundos, el motivo, y no los del anterior', async () => {
  const { state, frames, last } = setup();
  await frames(30);
  state.here = unavailable('No se pueden leer los objetos de este mapa');
  state.mapId = 37;
  await frames(120);
  expect(last()).toMatchObject({ place: 'Ruta 32' });
  await frames(30);
  expect(last()).toEqual({ reason: 'No se pueden leer los objetos de este mapa' });
});

test('si tampoco se sabe dónde está el jugador, los últimos siguen: nada dice que haya cambiado de mapa', async () => {
  const { state, frames, last } = setup();
  await frames(30);
  state.here = unavailable('No hay mapa en marcha');
  state.mapId = null;
  await frames(300);
  expect(last()).toEqual({ items: [POTION], place: 'Ruta 32', at: null });
});

test('contesta los nombres del juego, y al quitarla deja de mandar', async () => {
  const { frames, active, posted, ask, sent } = setup();
  await frames(0);
  const before = posted.length;
  ask({ t: 'names' });
  await frames(0);
  expect(posted.length).toBe(before + 1);
  active.dispose();
  await frames(60);
  expect(sent()).toEqual([]);
});

test('lee en el fotograma 14 de cada 30, no a la vez que los demás paneles', async () => {
  const { frames, posted } = setup();
  await frames(0);
  const before = posted.length;
  await frames(13);
  expect(posted).toHaveLength(before);
  await frames(14);
  expect(posted).toHaveLength(before + 1);
});
