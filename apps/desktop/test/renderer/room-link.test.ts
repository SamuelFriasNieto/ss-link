import type { PeerHello, RoomPeer } from '@ss-link/core';
import { describe, expect, test } from 'vitest';
import type { FromEngine, FromWindow } from '../../src/engine/protocol';
import { linkRoomToEngine, type EngineLike, type RoomLike } from '../../src/renderer/room-link';

const hello: PeerHello = {
  systemId: 'nds',
  familyId: 'pokemon',
  engineId: 'pokemon-gen4',
  versionId: 'soul-silver-es',
  label: 'SoulSilver',
  familyWire: 1,
  features: ['friend-panel'],
};
const pablo: RoomPeer = { id: 'p1', name: 'Pablo', appVersion: '0.2.0', game: null };

/** La sala de mentira: guarda lo que le piden y deja simular lo que llega. */
function fakeRoom() {
  const peerCbs = new Set<(p: RoomPeer[]) => void>();
  const msgCbs = new Set<(from: string, ch: string, msg: unknown) => void>();
  const sent: unknown[] = [];
  const games: (PeerHello | null)[] = [];
  const room: RoomLike = {
    peers: [pablo],
    onPeers: (cb) => (peerCbs.add(cb), { dispose: () => peerCbs.delete(cb) }),
    onMessage: (cb) => (msgCbs.add(cb), { dispose: () => msgCbs.delete(cb) }),
    send: (to, ch, msg) => (sent.push({ to, ch, msg }), true),
    setGame: (h) => void games.push(h),
  };
  return {
    room,
    sent,
    games,
    peers: (p: RoomPeer[]) => peerCbs.forEach((cb) => cb(p)),
    message: (from: string, ch: string, msg: unknown) => msgCbs.forEach((cb) => cb(from, ch, msg)),
  };
}

/** El motor de mentira: guarda lo que le manda la ventana y deja simular lo que manda él. */
function fakeEngine() {
  const cbs = new Map<string, Set<(m: FromEngine) => void>>();
  const got: FromWindow[] = [];
  const engine: EngineLike = {
    send: (m) => void got.push(m),
    on: (t, cb) => {
      const set = cbs.get(t) ?? new Set();
      set.add(cb as (m: FromEngine) => void);
      cbs.set(t, set);
      return { dispose: () => set.delete(cb as (m: FromEngine) => void) };
    },
  };
  return { engine, got, emit: (m: FromEngine) => cbs.get(m.t)?.forEach((cb) => cb(m)) };
}

const session: FromEngine = {
  t: 'session',
  label: 'SoulSilver',
  gameId: 'soul-silver',
  locale: 'es',
  level: 'exact',
  gameCode: 'IPGS',
  features: [],
  hello,
  keepsSound: true,
  canWiden: false,
  resolution: { wanted: 1, shown: 1 },
  screens: [],
  stick: false,
  withoutXY: false,
  clockSetInGame: false,
  savedAt: null,
  states: { slots: [null, null, null, null], canUndo: false },
};

describe('linkRoomToEngine', () => {
  test('al arrancar la sesión, anuncia el juego a la sala y pasa al motor quién hay', () => {
    const r = fakeRoom();
    const e = fakeEngine();
    linkRoomToEngine(r.room, e.engine);
    e.emit(session);
    expect(r.games).toEqual([hello]);
    expect(e.got).toEqual([{ t: 'room', peers: [pablo] }]);
  });

  test('cada cambio en la sala y cada mensaje que llega pasan al motor', () => {
    const r = fakeRoom();
    const e = fakeEngine();
    linkRoomToEngine(r.room, e.engine);
    r.peers([]);
    r.message('p1', 'friend-panel', { v: 1 });
    expect(e.got).toEqual([
      { t: 'room', peers: [] },
      { t: 'net', from: 'p1', ch: 'friend-panel', msg: { v: 1 } },
    ]);
  });

  test('lo que el motor quiere enviar sale por la sala', () => {
    const r = fakeRoom();
    const e = fakeEngine();
    linkRoomToEngine(r.room, e.engine);
    e.emit({ t: 'net-send', to: '*', ch: 'friend-panel', msg: 2 });
    expect(r.sent).toEqual([{ to: '*', ch: 'friend-panel', msg: 2 }]);
  });

  test('los canales de la app (app.*, como el chat) no llegan al motor', () => {
    const r = fakeRoom();
    const e = fakeEngine();
    linkRoomToEngine(r.room, e.engine);
    r.message('p1', 'app.chat', { v: 1, text: 'hola' });
    expect(e.got).toEqual([]);
  });

  test('el motor no puede enviar por los canales de la app (app.*)', () => {
    const r = fakeRoom();
    const e = fakeEngine();
    linkRoomToEngine(r.room, e.engine);
    e.emit({ t: 'net-send', to: '*', ch: 'app.chat', msg: { v: 1, text: 'soy otro' } });
    expect(r.sent).toEqual([]);
  });

  test('cuando el motor para o se suelta el enlace, se retira el juego y deja de pasar nada', () => {
    const r = fakeRoom();
    const e = fakeEngine();
    const link = linkRoomToEngine(r.room, e.engine);
    e.emit(session);
    e.emit({ t: 'stopped' });
    expect(r.games).toEqual([hello, null]);
    link.dispose();
    expect(r.games).toEqual([hello, null, null]);
    r.message('p1', 'x', 1);
    e.emit({ t: 'net-send', to: '*', ch: 'x', msg: 1 });
    expect(e.got).toEqual([{ t: 'room', peers: [pablo] }]);
    expect(r.sent).toEqual([]);
  });
});

test('el motor recibe a qué juega cada amigo en su propio idioma, y la sala anuncia el tuyo sin tocar', () => {
  const r = fakeRoom();
  const e = fakeEngine();
  linkRoomToEngine(r.room, e.engine);
  e.emit({ ...session, locale: 'en' });
  r.peers([{ ...pablo, game: { ...hello, label: 'Pokémon Edición Plata SoulSilver (España)' } }]);
  expect(e.got.at(-1)).toMatchObject({ t: 'room', peers: [{ id: 'p1', game: { versionId: 'soul-silver-es', label: 'Pokémon SoulSilver (Spain)' } }] });
  expect(r.games).toEqual([hello]);
});
