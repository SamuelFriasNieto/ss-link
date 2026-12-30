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
import { type Actor, ON_SCREEN, type OnScreen, OVERWORLD, type Overworld, POSITION, toWireActor } from '@ss-link/family-pokemon';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { FriendsOnMapMsg } from '../messages';
import { friendsOnMapLogic } from './index';

const game: PeerHello = {
  systemId: 'nds',
  familyId: 'pokemon',
  engineId: 'pokemon-gen4',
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
const geodude = { species: 74, form: 0, female: false, shiny: true, x: 652, y: 407, facing: 'down' as const };
const withMon: Actor = { ...her, follower: geodude };

const EMOTE_CHANNEL = 'friends-on-map.emote';

function setup(already: RoomPeer[] = [], { onScreen = true } = {}) {
  let peers: RoomPeer[] = already;
  const peerCbs = new Set<(p: RoomPeer[]) => void>();
  const msgCbs = new Map<string, Set<(from: string, msg: unknown) => void>>();
  /** Lo mandado por el canal del personaje; `emotes`, por el de los emotes. */
  const sent: { to: string; msg: unknown }[] = [];
  const emotes: { to: string; msg: unknown }[] = [];
  const net: Network = {
    peers: () => peers,
    onPeers: (cb): Disposable => (peerCbs.add(cb), { dispose: () => peerCbs.delete(cb) }),
    channel: (name) => ({
      send: (to, msg) => void (name === EMOTE_CHANNEL ? emotes : sent).push({ to, msg: JSON.parse(JSON.stringify(msg)) }),
      on: (cb): Disposable => {
        const set = msgCbs.get(name) ?? new Set();
        msgCbs.set(name, set.add(cb));
        return { dispose: () => set.delete(cb) };
      },
    }),
  };
  const posted: FriendsOnMapMsg[] = [];
  let toLogic: (m: unknown) => void = () => {};
  const bridge: UiBridge = {
    channel: <M>() => ({
      post: (m: M) => void posted.push(m as FriendsOnMapMsg),
      on: (cb: (m: M) => void) => ((toLogic = cb as (m: unknown) => void), { dispose() {} }),
    }),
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
  /** Dónde dice el motor que sale cada uno en la pantalla. */
  const spots: { now: ReturnType<OnScreen['where']> } = { now: { self: { screen: 0, x: 128, y: 80 }, friends: new Map() } };
  if (onScreen) capabilities.provide(ON_SCREEN, { where: () => spots.now }, 'engine');

  const events = new EventBus<CoreEvents>();
  const ctx: SessionContext = {
    locale: 'es',
    rom: { sha1: 'x', header: { title: 'T', gameCode: 'IPGS' }, systemId: 'nds' },
    match: null,
    capabilities,
    ports,
    events,
    memory: () => null,
  };
  const active = friendsOnMapLogic.activate(ctx);
  let n = 0;
  return {
    state,
    spots,
    sent,
    emotes,
    posted,
    active,
    shown: () => shown,
    shows: () => shows,
    setPeers: (p: RoomPeer[]) => ((peers = p), peerCbs.forEach((cb) => cb(p))),
    receive: (id: string, msg: unknown, channel = 'friends-on-map') => msgCbs.get(channel)?.forEach((cb) => cb(id, msg)),
    ui: (m: unknown) => toLogic(m),
    frames: (count = 1) => {
      for (let i = 0; i < count; i++) events.emit('frame', ++n);
    },
  };
}

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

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
  test('a los amigos que han mandado su personaje, siempre: no hay interruptor', () => {
    const { setPeers, receive, frames, shown } = setup();
    setPeers([ana, leo]);
    receive('p1', from(her));
    frames();
    expect(shown()).toEqual({ p1: toWireActor(her) });
  });

  test('con su Pokémon, si lo lleva (ADR 0049)', () => {
    const { setPeers, receive, frames, shown } = setup();
    setPeers([ana]);
    receive('p1', from(withMon));
    frames();
    expect(shown().p1.follower).toEqual(geodude);
  });

  test('también a quien ya estaba en la sala al cargar el juego', () => {
    const { receive, frames, shown, sent } = setup([ana]);
    receive('p1', from(her));
    frames();
    expect(shown()).toHaveProperty('p1');
    expect(sent).toEqual([{ to: '*', msg: from(me) }]);
  });

  test('quien se esconde o se va de la sala deja de verse', () => {
    const { setPeers, receive, frames, shown } = setup();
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
    const { setPeers, receive, frames, shown, sent } = setup();
    frames(5);
    setPeers([ana]);
    receive('p1', from(her));
    setPeers([peer]); // ha cambiado de juego
    receive('p1', from(her));
    frames();
    expect(shown()).toEqual({});
    expect(sent.filter((s) => s.to === 'p1')).toHaveLength(1);
  });

  test.each([null, 'x', {}, { v: 2, actor: null }, { v: 1 }, { v: 1, actor: { ...toWireActor(her), x: -1 } }])(
    'un mensaje que no cuadra (%j) lo quita del mapa',
    (msg) => {
      const { setPeers, receive, frames, shown } = setup();
      setPeers([ana]);
      receive('p1', from(her));
      receive('p1', msg);
      frames();
      expect(shown()).toEqual({});
    },
  );

  test('se atiende al juego en cada fotograma aunque no haya nadie: así se limpian los restos', () => {
    const { frames, shows } = setup();
    frames(5);
    expect(shows()).toBe(5);
  });
});

describe('tu Pokémon viaja con tu personaje (ADR 0049)', () => {
  test('en el mismo mensaje, que una app anterior entiende igual', () => {
    const { state, sent, frames } = setup();
    state.self = withMon;
    frames(5);
    expect(sent).toEqual([{ to: '*', msg: from(withMon) }]);
    expect((sent[0].msg as { v: number }).v).toBe(1);
  });
});

describe('emotes (ADR 0048)', () => {
  test('el tuyo: lo ves tú, y va a todos por su propio canal', () => {
    const { ui, emotes, posted, frames } = setup();
    frames();
    ui({ emote: 3 });
    frames();
    expect(emotes).toEqual([{ to: '*', msg: { v: 1, emote: 'heart' } }]);
    expect(posted.at(-1)?.emotes).toEqual({ self: 'heart', friends: {} });
  });

  test('dura 2 segundos, y uno nuevo sustituye al anterior sin esperar', () => {
    const { ui, posted, frames } = setup();
    ui({ emote: 1 });
    frames();
    vi.advanceTimersByTime(1500);
    ui({ emote: 2 });
    frames();
    expect(posted.at(-1)?.emotes.self).toBe('question');
    vi.advanceTimersByTime(1900);
    frames();
    expect(posted.at(-1)?.emotes.self).toBe('question');
    vi.advanceTimersByTime(200);
    frames();
    expect(posted.at(-1)?.emotes.self).toBeNull();
  });

  test('como mucho 4 por segundo a la sala: la sala tiene un límite para todos los canales', () => {
    const { ui, emotes, posted, frames } = setup();
    for (let i = 0; i < 10; i++) ui({ emote: (i % 8) + 1 });
    frames();
    expect(emotes).toHaveLength(4);
    expect(posted.at(-1)?.emotes.self).toBe('question'); // tú ves el último
    vi.advanceTimersByTime(1000);
    ui({ emote: 8 });
    expect(emotes).toHaveLength(5);
  });

  test.each([0, 9, 1.5, '1', null])('una tecla que no es de un emote (%j) no hace nada', (emote) => {
    const { ui, emotes, frames } = setup();
    ui({ emote });
    frames();
    expect(emotes).toEqual([]);
  });

  test('el de un amigo dura 2 segundos desde que llega', () => {
    const { setPeers, receive, posted, frames } = setup();
    setPeers([ana]);
    receive('p1', { v: 1, emote: 'zzz' }, EMOTE_CHANNEL);
    frames();
    expect(posted.at(-1)?.emotes.friends).toEqual({ p1: 'zzz' });
    vi.advanceTimersByTime(2100);
    frames();
    expect(posted.at(-1)?.emotes.friends).toEqual({});
  });

  test.each([null, { v: 2, emote: 'heart' }, { v: 1, emote: 'baile' }, { v: 1, emote: 'toString' }, { v: 1 }])(
    'uno que no se entiende (%j) se descarta',
    (msg) => {
      const { setPeers, receive, posted, frames } = setup();
      setPeers([ana]);
      receive('p1', msg, EMOTE_CHANNEL);
      frames();
      expect(posted.at(-1)?.emotes.friends ?? {}).toEqual({});
    },
  );

  test('de quien no está en la sala, o con quien no se puede, no se enseña; al irse, se borra el suyo', () => {
    const { setPeers, receive, posted, frames } = setup();
    receive('p9', { v: 1, emote: 'heart' }, EMOTE_CHANNEL);
    setPeers([{ ...leo, game: null }]);
    receive('p2', { v: 1, emote: 'heart' }, EMOTE_CHANNEL);
    setPeers([ana]);
    receive('p1', { v: 1, emote: 'heart' }, EMOTE_CHANNEL);
    frames();
    expect(posted.at(-1)?.emotes.friends).toEqual({ p1: 'heart' });
    setPeers([]);
    frames();
    expect(posted.at(-1)?.emotes.friends).toEqual({});
  });
});

describe('lo que sabe la interfaz', () => {
  test('al montarse recibe el estado, aunque no haya cambiado nada; después, solo los cambios', () => {
    const { ui, posted, frames } = setup();
    frames(10);
    ui({ ready: true });
    const before = posted.length;
    expect(posted.at(-1)).toEqual({
      friends: [],
      spots: { self: { screen: 0, x: 128, y: 80 }, friends: {} },
      emotes: { self: null, friends: {} },
      reason: null,
    });
    frames(50);
    expect(posted).toHaveLength(before);
  });

  test('dónde sale cada uno en la pantalla, en cada fotograma que cambia', () => {
    const { setPeers, receive, spots, posted, frames } = setup();
    setPeers([ana]);
    receive('p1', from(her));
    spots.now = { self: { screen: 0, x: 128, y: 80 }, friends: new Map([['p1', { screen: 0, x: 96, y: 80 }]]) };
    frames();
    expect(posted.at(-1)?.spots).toEqual({ self: { screen: 0, x: 128, y: 80 }, friends: { p1: { screen: 0, x: 96, y: 80 } } });
    spots.now = { self: { screen: 0, x: 128, y: 80 }, friends: new Map([['p1', { screen: 0, x: 97, y: 80 }]]) };
    frames();
    expect(posted.at(-1)?.spots?.friends.p1.x).toBe(97);
  });

  test('si el juego no dice dónde sale cada uno, no hay sitios: ni emotes ni flechas', () => {
    const { posted, frames, ui } = setup([], { onScreen: false });
    frames();
    ui({ ready: true });
    expect(posted.at(-1)?.spots).toBeNull();
  });

  describe('dónde está cada amigo, para su etiqueta', () => {
    const whereIs = (peer: RoomPeer, actor: Actor | null, mine: Actor = me) => {
      const { state, setPeers, receive, posted, frames } = setup();
      state.self = mine;
      setPeers([peer]);
      if (actor) receive(peer.id, from(actor));
      frames();
      return posted.at(-1)?.friends;
    };

    test('en tu mapa: a cuántas casillas y hacia dónde', () => {
      expect(whereIs(ana, { ...her, x: 650, y: 401 })).toEqual([{ id: 'p1', name: 'Ana', where: { kind: 'near', tiles: 11, dx: -4, dy: -7 } }]);
    });

    test('en otra zona de exteriores también, porque las casillas siguen', () => {
      expect(whereIs(ana, { ...her, mapId: 67, x: 664 })?.[0].where).toEqual({ kind: 'near', tiles: 10, dx: 10, dy: 0 });
    });

    test('en otro mapa del mismo juego', () => {
      expect(whereIs(ana, { ...her, mapId: 70, outdoors: false })?.[0].where).toEqual({ kind: 'map' });
    });

    test('en exteriores que no comparten coordenadas, es otro mapa', () => {
      const [mine, hers] = [
        { ...me, area: 1 },
        { ...her, mapId: 67, area: 2 },
      ];
      expect(whereIs(ana, hers, mine)?.[0].where).toEqual({ kind: 'map' });
      expect(whereIs(ana, { ...hers, area: 1 }, mine)?.[0].where).toMatchObject({ kind: 'near' });
    });

    test('en otro mundo, o con otro juego: cuál', () => {
      expect(whereIs(ana, { ...her, world: 'sinnoh' })?.[0].where).toEqual({ kind: 'game', game: 'Pokémon SoulSilver (IPGE)' });
      expect(whereIs({ ...leo, game: { ...game, familyId: 'otra', label: 'Tetris' } }, null)?.[0]).toEqual({
        id: 'p2',
        name: 'Leo',
        where: { kind: 'game', game: 'Tetris' },
      });
    });

    test('si aún no ha dicho dónde está, o sin juego, no se sabe', () => {
      expect(whereIs(ana, null)?.[0].where).toEqual({ kind: 'unknown' });
      expect(whereIs({ ...leo, game: null }, null)?.[0].where).toEqual({ kind: 'unknown' });
    });

    test('mientras tú estás en un combate, desde donde estabas', () => {
      const { state, setPeers, receive, posted, frames } = setup();
      frames();
      state.self = 'away';
      setPeers([ana]);
      receive('p1', from({ ...her, x: 650 }));
      frames();
      expect(posted.at(-1)?.friends[0].where).toEqual({ kind: 'near', tiles: 4, dx: -4, dy: 0 });
    });
  });

  test('un mensaje raro de la interfaz no rompe nada', () => {
    const { ui, posted } = setup();
    for (const m of [null, 'x', {}, undefined, { emote: {} }]) expect(() => ui(m)).not.toThrow();
    expect(posted).toEqual([]);
  });

  test('si en esta versión no se puede, el motivo', () => {
    const { ui, posted, frames, state } = setup();
    state.self = unavailable('Esta versión del juego no se reconoce');
    frames();
    vi.advanceTimersByTime(3000);
    frames();
    ui({ ready: true });
    expect(posted.at(-1)?.reason).toBe('Esta versión del juego no se reconoce');
  });

  test('un motivo pasajero (el juego aún arranca) no llega al aviso: solo el que dura 3 segundos', () => {
    const { posted, frames, state } = setup();
    state.self = unavailable('El juego aún está arrancando');
    frames();
    vi.advanceTimersByTime(2000);
    frames();
    state.self = me;
    frames();
    expect(posted.every((p) => p.reason === null)).toBe(true);
  });

  test('los sitios en la pantalla van en píxeles enteros: un movimiento de menos de un píxel no se manda', () => {
    const { spots, posted, frames } = setup();
    spots.now = { self: { screen: 0, x: 128.2, y: 79.9 }, friends: new Map() };
    frames();
    const before = posted.length;
    expect(posted.at(-1)?.spots?.self).toEqual({ screen: 0, x: 128, y: 80 });
    spots.now = { self: { screen: 0, x: 128.4, y: 80.1 }, friends: new Map() };
    frames();
    expect(posted).toHaveLength(before);
  });
});
