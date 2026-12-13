import {
  CapabilityRegistry,
  EventBus,
  isUnavailable,
  NETWORK,
  PortRegistry,
  UI_BRIDGE,
  unavailable,
  type CoreEvents,
  type Disposable,
  type Network,
  type PeerHello,
  type RoomPeer,
  type SessionContext,
  type UiBridge,
} from '@ss-link/core';
import { type Actor, OVERWORLD, type Overworld, POSITION, toWireActor } from '@ss-link/family-pokemon';
import { describe, expect, test } from 'vitest';
import type { FriendsOnMapMsg } from '../messages';
import { friendsOnMapLogic } from './index';

const game: PeerHello = {
  systemId: 'nds',
  familyId: 'pokemon',
  engineId: 'pokemon-hgss',
  versionId: null,
  label: 'Pokémon SoulSilver (IPGE)',
  familyWire: 1,
  features: ['friend-panel', 'friends-on-map'],
};
const ana: RoomPeer = { id: 'p1', name: 'Ana', appVersion: '0.4.0', game };
const leo: RoomPeer = { id: 'p2', name: 'Leo', appVersion: '0.4.0', game };

const me: Actor = { world: 'johto', mapId: 33, x: 654, y: 408, outdoors: true, facing: 'down', look: 'boy', pace: 'walk' };
const her: Actor = { ...me, x: 652, look: 'girl' };
const from = (actor: Actor | null) => ({ v: 1, actor: actor && toWireActor(actor) });

function setup(already: RoomPeer[] = []) {
  let peers: RoomPeer[] = already;
  const peerCbs = new Set<(p: RoomPeer[]) => void>();
  const msgCbs = new Set<(from: string, msg: unknown) => void>();
  const sent: { to: string; msg: unknown }[] = [];
  const net: Network = {
    peers: () => peers,
    onPeers: (cb): Disposable => (peerCbs.add(cb), { dispose: () => peerCbs.delete(cb) }),
    channel: () => ({
      send: (to, msg) => void sent.push({ to, msg: JSON.parse(JSON.stringify(msg)) }),
      on: (cb): Disposable => (msgCbs.add(cb), { dispose: () => msgCbs.delete(cb) }),
    }),
  };
  const posted: FriendsOnMapMsg[] = [];
  let toLogic: (m: unknown) => void = () => {};
  const bridge: UiBridge = {
    channel: <M>() => ({ post: (m: M) => void posted.push(m as FriendsOnMapMsg), on: (cb: (m: M) => void) => ((toLogic = cb as (m: unknown) => void), { dispose() {} }) }),
  };
  const ports = new PortRegistry();
  ports.set(UI_BRIDGE, bridge);
  ports.set(NETWORK, net);
  const capabilities = new CapabilityRegistry();

  const state = { self: me as ReturnType<Overworld['self']>, position: { world: 'johto', mapId: 33, x: 654, y: 408 } };
  /** Lo que se ha pedido enseñar en el último fotograma. */
  let shown: Record<string, Actor> = {};
  let shows = 0;
  capabilities.provide(
    OVERWORLD,
    { self: () => state.self, show: (friends) => (shows++, (shown = Object.fromEntries(friends)), isUnavailable(state.self) ? [] : [...friends.keys()]) },
    'engine',
  );
  capabilities.provide(POSITION, { read: () => state.position }, 'engine');

  const events = new EventBus<CoreEvents>();
  const ctx: SessionContext = { rom: { sha1: 'x', header: { title: 'T', gameCode: 'IPGS' }, systemId: 'nds' }, match: null, capabilities, ports, events, memory: () => null };
  const active = friendsOnMapLogic.activate(ctx);
  let n = 0;
  return {
    state,
    sent,
    posted,
    active,
    shown: () => shown,
    shows: () => shows,
    setPeers: (p: RoomPeer[]) => ((peers = p), peerCbs.forEach((cb) => cb(p))),
    receive: (id: string, msg: unknown) => msgCbs.forEach((cb) => cb(id, msg)),
    ui: (m: unknown) => toLogic(m),
    frames: (count = 1) => {
      for (let i = 0; i < count; i++) events.emit('frame', ++n);
    },
  };
}

describe('lo que se manda', () => {
  test('tu personaje, a todos y solo cuando cambia', () => {
    const { state, sent, frames } = setup();
    frames(20);
    expect(sent).toEqual([{ to: '*', msg: from(me) }]);
    state.self = { ...me, x: 655 };
    frames(20);
    expect(sent).toHaveLength(2);
    expect(sent[1]).toEqual({ to: '*', msg: from({ ...me, x: 655 }) });
  });

  test('como mucho 15 veces por segundo, y lo último llega siempre', () => {
    const { state, sent, frames } = setup();
    for (let i = 1; i <= 60; i++) {
      state.self = { ...me, x: 654 + i }; // a 5×, una casilla por fotograma
      frames();
    }
    expect(sent.length).toBeLessThanOrEqual(15);
    frames(4);
    expect(sent.at(-1)).toEqual({ to: '*', msg: from({ ...me, x: 714 }) });
  });

  test('si no hay que dibujarte, lo dice', () => {
    const { state, sent, frames } = setup();
    frames(5);
    state.self = 'hidden';
    frames(5);
    expect(sent.at(-1)).toEqual({ to: '*', msg: from(null) });
  });

  test('en un combate no manda nada: para los demás sigues donde estabas', () => {
    const { state, sent, frames } = setup();
    frames(5);
    state.self = 'away';
    frames(60);
    expect(sent).toHaveLength(1);
  });

  test('a quien entra en la sala le manda cómo estás ahora; a los demás no se lo repite', () => {
    const { sent, setPeers, frames } = setup();
    frames(5);
    setPeers([ana]);
    expect(sent.slice(1)).toEqual([{ to: 'p1', msg: from(me) }]);
    setPeers([ana, leo]);
    expect(sent.slice(2)).toEqual([{ to: 'p2', msg: from(me) }]);
  });

  test('si vuelve a entrar, se le manda otra vez', () => {
    const { sent, setPeers, frames } = setup();
    frames(5);
    setPeers([ana]);
    setPeers([]);
    setPeers([ana]);
    expect(sent.filter((s) => s.to === 'p1')).toHaveLength(2);
  });

  test('en una versión que no se reconoce manda lo que sabe: mapa, casilla y hacia dónde ha dado el último paso', () => {
    const { state, sent, frames } = setup();
    state.self = unavailable('Esta versión del juego no se reconoce');
    frames(20);
    expect(sent.at(-1)).toEqual({ to: '*', msg: from({ ...me, outdoors: false }) });
    state.position = { ...state.position, x: 653 };
    frames(20);
    expect(sent.at(-1)).toEqual({ to: '*', msg: from({ ...me, outdoors: false, x: 653, facing: 'left' }) });
  });
});

describe('a quién se ve', () => {
  test('a los amigos que han mandado su personaje, con su nombre', () => {
    const { setPeers, receive, ui, frames, shown, posted } = setup();
    ui({ enabled: true });
    setPeers([ana, leo]);
    receive('p1', from(her));
    frames();
    expect(shown()).toEqual({ p1: toWireActor(her) });
    expect(posted.at(-1)).toEqual({ seen: ['Ana'], reason: null });
  });

  test('hasta que la interfaz no dice que sí, a nadie; y si se apaga, se quitan', () => {
    const { setPeers, receive, ui, frames, shown } = setup();
    setPeers([ana]);
    receive('p1', from(her));
    frames();
    expect(shown()).toEqual({});
    ui({ enabled: true });
    frames();
    expect(shown()).toHaveProperty('p1');
    ui({ enabled: false });
    frames();
    expect(shown()).toEqual({});
  });

  test('apagado, los demás te siguen viendo', () => {
    const { ui, sent, frames } = setup();
    ui({ enabled: false });
    frames(5);
    expect(sent).toEqual([{ to: '*', msg: from(me) }]);
  });

  test('también a quien ya estaba en la sala al cargar el juego', () => {
    const { receive, ui, frames, shown, sent } = setup([ana]);
    ui({ enabled: true });
    receive('p1', from(her));
    frames();
    expect(shown()).toHaveProperty('p1');
    expect(sent).toEqual([{ to: '*', msg: from(me) }]);
  });

  test('quien se esconde o se va de la sala deja de verse', () => {
    const { setPeers, receive, ui, frames, shown } = setup();
    ui({ enabled: true });
    setPeers([ana, leo]);
    receive('p1', from(her));
    receive('p2', from(her));
    receive('p1', from(null));
    frames();
    expect(Object.keys(shown())).toEqual(['p2']);
    setPeers([ana]);
    frames();
    expect(shown()).toEqual({});
  });

  test.each([
    ['sin juego', { ...ana, game: null }],
    ['con una app que no tiene esto', { ...ana, game: { ...game, features: ['friend-panel'] } }],
    ['con un juego de otra familia', { ...ana, game: { ...game, familyId: 'otra' } }],
    ['con otro formato de datos', { ...ana, game: { ...game, familyWire: 2 } }],
  ])('%s, ni se le ve ni se le manda nada', (_why, peer) => {
    const { setPeers, receive, ui, frames, shown, sent } = setup();
    ui({ enabled: true });
    frames(5);
    setPeers([ana]);
    receive('p1', from(her));
    setPeers([peer]); // ha cambiado de juego
    receive('p1', from(her));
    frames();
    expect(shown()).toEqual({});
    expect(sent.filter((s) => s.to === 'p1')).toHaveLength(1);
  });

  test.each([null, 'x', {}, { v: 2, actor: null }, { v: 1 }, { v: 1, actor: { ...toWireActor(her), x: -1 } }])('un mensaje que no cuadra (%j) lo quita del mapa', (msg) => {
    const { setPeers, receive, ui, frames, shown } = setup();
    ui({ enabled: true });
    setPeers([ana]);
    receive('p1', from(her));
    receive('p1', msg);
    frames();
    expect(shown()).toEqual({});
  });

  test('se atiende al juego en cada fotograma aunque no haya nadie: así se limpian los restos', () => {
    const { frames, shows } = setup();
    frames(5);
    expect(shows()).toBe(5);
  });
});

describe('lo que sabe la interfaz', () => {
  test('al montarse recibe el estado, aunque no haya cambiado nada; después, solo los cambios', () => {
    const { ui, posted, frames } = setup();
    frames(10);
    ui({ enabled: true });
    const before = posted.length;
    expect(posted.at(-1)).toEqual({ seen: [], reason: null });
    frames(50);
    expect(posted).toHaveLength(before);
  });

  test('un mensaje raro de la interfaz no rompe nada', () => {
    const { ui, posted } = setup();
    for (const m of [null, 'x', {}, undefined]) expect(() => ui(m)).not.toThrow();
    expect(posted).toEqual([]);
  });

  test('si en esta versión no se puede, el motivo', () => {
    const { ui, posted, frames, state } = setup();
    state.self = unavailable('Esta versión del juego no se reconoce');
    ui({ enabled: true });
    frames();
    expect(posted.at(-1)).toEqual({ seen: [], reason: 'Esta versión del juego no se reconoce' });
  });
});
