import {
  CapabilityRegistry,
  EventBus,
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
import { PARTY, POSITION, type PartyMon } from '@ss-link/family-pokemon';
import { partyMon } from '@ss-link/family-pokemon/testing';
import { describe, expect, test } from 'vitest';
import type { FriendPanelMsg } from '../messages';
import { friendPanelLogic } from './index';

const chikorita: PartyMon = partyMon({ pid: 7, species: 152, nickname: 'CHIKORITA', level: 5, hp: 20, maxHp: 20 });
/** Lo que viaja por la sala de chikorita: el resumen y el detalle de su tarjeta (ADR 0021). */
const chikoritaWire = {
  pid: 7,
  species: 152,
  nickname: 'CHIKORITA',
  level: 5,
  hp: 20,
  maxHp: 20,
  details: { nature: 7, form: 0, stats: chikorita.stats, ivs: chikorita.ivs, evs: chikorita.evs },
};
const cyndaquil = { pid: 8, species: 155, nickname: 'Fuego', level: 7, hp: 22, maxHp: 24 };

const game: PeerHello = {
  systemId: 'nds',
  familyId: 'pokemon',
  engineId: 'pokemon-hgss',
  versionId: 'soul-silver-es',
  label: 'Pokémon Edición Plata SoulSilver (España)',
  familyWire: 1,
  features: ['status-panel', 'friend-panel'],
};
const pablo: RoomPeer = { id: 'p1', name: 'Pablo', appVersion: '0.2.0', game };

/** La sala de mentira: quién hay, lo que se envía por el canal y lo que llega. */
function fakeNetwork() {
  let peers: RoomPeer[] = [];
  const peerCbs = new Set<(p: RoomPeer[]) => void>();
  const msgCbs = new Set<(from: string, msg: unknown) => void>();
  const sent: { to: string; msg: unknown }[] = [];
  const net: Network = {
    peers: () => peers,
    onPeers: (cb): Disposable => (peerCbs.add(cb), { dispose: () => peerCbs.delete(cb) }),
    channel: (id) => ({
      send: (to, msg) => void sent.push({ to, msg: JSON.parse(JSON.stringify({ id, msg })).msg }),
      on: (cb): Disposable => (msgCbs.add(cb), { dispose: () => msgCbs.delete(cb) }),
    }),
  };
  return {
    net,
    sent,
    setPeers: (p: RoomPeer[]) => ((peers = p), peerCbs.forEach((cb) => cb(p))),
    receive: (from: string, msg: unknown) => msgCbs.forEach((cb) => cb(from, msg)),
  };
}

function setup() {
  const posted: FriendPanelMsg[] = [];
  let fromUi: (m: unknown) => void = () => {};
  const bridge: UiBridge = {
    channel: <M>() => ({ post: (m: M) => void posted.push(m as FriendPanelMsg), on: (cb: (m: M) => void) => ((fromUi = cb as (m: unknown) => void), { dispose() {} }) }),
  };
  const room = fakeNetwork();
  const ports = new PortRegistry();
  ports.set(UI_BRIDGE, bridge);
  ports.set(NETWORK, room.net);
  const events = new EventBus<CoreEvents>();
  const ctx: SessionContext = {
    rom: { sha1: 'x', header: { title: 'T', gameCode: 'IPGS' }, systemId: 'nds' },
    match: null,
    capabilities: new CapabilityRegistry(),
    ports,
    events,
    memory: () => null,
  };
  const mine = {
    position: { world: 'johto', mapId: 61, x: 4, y: 8 } as { world: string; mapId: number; x: number; y: number } | null,
    party: [chikorita] as PartyMon[] | null,
  };
  ctx.capabilities.provide(POSITION, { read: () => mine.position ?? unavailable('sin posición') }, 'engine');
  ctx.capabilities.provide(PARTY, { read: () => (mine.party ? { mons: mine.party, source: 'engine' } : unavailable('sin equipo')) }, 'engine');
  let count = 0;
  const frames = (n: number) => {
    for (let i = 0; i < n; i++) events.emit('frame', ++count);
  };
  friendPanelLogic.activate(ctx);
  return { ...room, posted, mine, frames, last: () => posted.at(-1)!, ui: (m: unknown) => fromUi(m) };
}

const state = (position: unknown, party: unknown) => ({ v: 1, position, party });
const herePosition = { protocol: 1, world: 'johto', mapId: 61, x: 4, y: 8 };

describe('friendPanelLogic: lo que se envía', () => {
  test('necesita la interfaz y la sala', () => {
    expect(friendPanelLogic.requiresPorts).toEqual([UI_BRIDGE, NETWORK]);
  });

  test('cada 10 fotogramas lee posición y equipo y, solo si han cambiado, los manda a todos', () => {
    const s = setup();
    s.frames(9);
    expect(s.sent).toEqual([]);
    s.frames(1);
    expect(s.sent).toEqual([{ to: '*', msg: state(herePosition, [chikoritaWire]) }]);
    s.frames(20);
    expect(s.sent).toHaveLength(1);
    s.mine.position = { world: 'johto', mapId: 61, x: 5, y: 8 };
    s.frames(10);
    expect(s.sent.at(-1)).toEqual({ to: '*', msg: state({ ...herePosition, x: 5 }, [chikoritaWire]) });
  });

  test('no manda los Pokémon que no pasarían la validación de los demás (para no estropear todo su estado)', () => {
    const s = setup();
    s.mine.party = [chikorita, { ...chikorita, pid: 9, level: 0 }, { ...chikorita, pid: 10, nickname: '' }];
    s.frames(10);
    expect(s.sent).toEqual([{ to: '*', msg: state(herePosition, [chikoritaWire]) }]);
  });

  test('sin posición o sin equipo, lo dice con null', () => {
    const s = setup();
    s.mine.position = null;
    s.mine.party = null;
    s.frames(10);
    expect(s.sent).toEqual([{ to: '*', msg: state(null, null) }]);
  });

  test('a quien entra en la sala con el panel le manda su estado; a quien no lo tiene, no', () => {
    const s = setup();
    s.frames(10);
    s.setPeers([{ ...pablo, id: 'p2', name: 'Ana', game: null }, pablo]);
    expect(s.sent.slice(1)).toEqual([{ to: 'p1', msg: state(herePosition, [chikoritaWire]) }]);
  });

  test('a quien carga el juego después también se lo manda, una vez', () => {
    const s = setup();
    s.frames(10);
    s.setPeers([{ ...pablo, game: null }]);
    expect(s.sent).toHaveLength(1);
    s.setPeers([pablo]);
    s.setPeers([pablo]);
    expect(s.sent.slice(1)).toEqual([{ to: 'p1', msg: state(herePosition, [chikoritaWire]) }]);
  });
});

describe('friendPanelLogic: lo que se muestra', () => {
  test('el detalle de la tarjeta de un amigo llega a la interfaz; uno que no cuadra se queda fuera sin perder el Pokémon', () => {
    const s = setup();
    s.frames(10);
    s.setPeers([pablo]);
    const details = chikoritaWire.details;
    s.receive('p1', state(herePosition, [{ ...cyndaquil, details: { ...details, stats: { ...details.stats, hp: 24 } } }, { ...cyndaquil, pid: 9, details: { ...details, nature: 99 } }]));
    const party = s.last().friends[0].party as { pid: number; details?: unknown }[];
    expect(party.map((m) => m.pid)).toEqual([8, 9]);
    expect(party[0].details).toEqual({ ...details, stats: { ...details.stats, hp: 24 } });
    expect(party[1].details).toBeUndefined();
  });

  test('la posición y el equipo de un amigo en el mismo mundo', () => {
    const s = setup();
    s.frames(10);
    s.setPeers([pablo]);
    s.receive('p1', state({ ...herePosition, mapId: 70, x: 1, y: 2 }, [cyndaquil]));
    expect(s.last()).toEqual({
      friends: [{ id: 'p1', name: 'Pablo', game: game.label, position: { mapId: 70, x: 1, y: 2 }, party: [cyndaquil] }],
    });
  });

  test('en otro mundo, su posición no se muestra', () => {
    const s = setup();
    s.frames(10);
    s.setPeers([pablo]);
    s.receive('p1', state({ ...herePosition, world: 'sinnoh' }, [cyndaquil]));
    expect(s.last().friends[0].position).toEqual({ reason: 'En otro mundo (sinnoh)' });
    expect(s.last().friends[0].party).toEqual([cyndaquil]);
  });

  test('sin tu posición no se sabe si estáis en el mismo mundo', () => {
    const s = setup();
    s.mine.position = null;
    s.frames(10);
    s.setPeers([pablo]);
    s.receive('p1', state(herePosition, [cyndaquil]));
    expect(s.last().friends[0].position).toEqual({ reason: 'Tu posición no está disponible' });
  });

  test.each([
    ['sin juego', { ...pablo, game: null }, 'Sin juego cargado'],
    ['sin el panel', { ...pablo, game: { ...game, features: ['status-panel'] } }, 'Su app no tiene el panel de amigos'],
    ['de otra familia', { ...pablo, game: { ...game, familyId: 'otra' } }, 'Juega a un juego de otra familia'],
    ['sin familia', { ...pablo, game: { ...game, familyId: null } }, 'Juega a un juego de otra familia'],
    ['con otro formato', { ...pablo, game: { ...game, familyWire: 2 } }, 'Usa otro formato de datos de Pokémon (versión 2)'],
  ])('un jugador %s: el motivo, y no se le hace caso', (_why, peer, reason) => {
    const s = setup();
    s.frames(10);
    s.setPeers([peer]);
    s.receive('p1', state(herePosition, [cyndaquil]));
    expect(s.last().friends[0]).toMatchObject({ position: { reason }, party: { reason } });
  });

  test('antes de que mande nada, y si manda algo que no se entiende', () => {
    const s = setup();
    s.frames(10);
    s.setPeers([pablo]);
    expect(s.last().friends[0]).toMatchObject({ position: { reason: 'Aún no ha enviado datos' }, party: { reason: 'Aún no ha enviado datos' } });
    for (const bad of [null, 'basura', state(herePosition, 'x'), state({ ...herePosition, mapId: -1 }, []), { v: 2, position: null, party: null }]) {
      s.receive('p1', bad);
      expect(s.last().friends[0]).toMatchObject({ position: { reason: 'Ha enviado datos que no se entienden' } });
    }
    s.receive('p1', state(null, null));
    expect(s.last().friends[0]).toMatchObject({ position: { reason: 'Su posición no está disponible' }, party: { reason: 'Su equipo no está disponible' } });
  });

  test('más de 6 Pokémon o uno mal formado invalidan el equipo entero', () => {
    const s = setup();
    s.frames(10);
    s.setPeers([pablo]);
    s.receive('p1', state(herePosition, Array(7).fill(cyndaquil)));
    expect(s.last().friends[0].party).toEqual({ reason: 'Ha enviado datos que no se entienden' });
    s.receive('p1', state(herePosition, [cyndaquil, { ...cyndaquil, level: 0 }]));
    expect(s.last().friends[0].party).toEqual({ reason: 'Ha enviado datos que no se entienden' });
  });

  test('quien se va desaparece, y se olvida lo que mandó', () => {
    const s = setup();
    s.frames(10);
    s.setPeers([pablo]);
    s.receive('p1', state(herePosition, [cyndaquil]));
    s.setPeers([]);
    expect(s.last()).toEqual({ friends: [] });
    s.setPeers([pablo]);
    expect(s.last().friends[0].party).toEqual({ reason: 'Aún no ha enviado datos' });
  });

  test('cuando la interfaz lo pide al montarse, le manda el estado aunque no haya cambiado (si no, se quedaría esperando)', () => {
    const s = setup();
    s.ui({ t: 'ready' });
    expect(s.posted).toEqual([{ friends: [] }, { friends: [] }]);
    s.ui('basura');
    s.ui(null);
    expect(s.posted).toHaveLength(2);
  });

  test('quien deja de ser compatible y vuelve no enseña datos viejos', () => {
    const s = setup();
    s.frames(10);
    s.setPeers([pablo]);
    s.receive('p1', state(herePosition, [cyndaquil]));
    s.setPeers([{ ...pablo, game: null }]);
    s.setPeers([pablo]);
    expect(s.last().friends[0].party).toEqual({ reason: 'Aún no ha enviado datos' });
  });

  test('al empezar dice que no hay nadie, y no repite el mismo mensaje a la interfaz', () => {
    const s = setup();
    expect(s.posted).toEqual([{ friends: [] }]);
    s.frames(30);
    expect(s.posted).toHaveLength(1);
  });
});
