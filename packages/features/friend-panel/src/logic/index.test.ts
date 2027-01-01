import {
  CapabilityRegistry,
  EventBus,
  NETWORK,
  PortRegistry,
  UI_BRIDGE,
  unavailable,
  type CoreEvents,
  type Disposable,
  type Locale,
  type Network,
  type PeerHello,
  type RoomPeer,
  type SessionContext,
  type UiBridge,
} from '@ss-link/core';
import {
  FRIEND_INTERACTION,
  type FriendInteraction,
  DUO_BATTLE,
  GAME_TEXT,
  type GameText,
  PLAYER_BATTLE,
  type PlayerBattle,
  type DuoBattle,
  lookOf,
  PARTY,
  POSITION,
  spriteKey,
  SPRITES,
  STORY,
  type PartyMon,
  type Story,
  TRADE,
  type Trade,
  toWire,
} from '@ss-link/family-pokemon';
import { partyMon, rawPk4 } from '@ss-link/family-pokemon/testing';
import { describe, expect, test } from 'vitest';
import type { FriendPanelMsg } from '../messages';
import { parseFriendState } from './state';
import { CHALLENGE_CHANNEL } from './challenge/wire';
import { TRADE_CHANNEL } from './trade/wire';
import { BATTLE_CHANNEL, DUO_CHANNEL } from './duo/wire';
import { FRIEND_PANEL_ID, friendPanelLogic } from './index';

const chikorita: PartyMon = partyMon({ pid: 7, species: 152, nickname: 'CHIKORITA', level: 5, hp: 20, maxHp: 20 });
/** Lo que viaja por la sala de chikorita: el resumen y el detalle de su tarjeta (ADR 0051). */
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
  engineId: 'pokemon-gen4',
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
  const msgCbs = new Map<string, Set<(from: string, msg: unknown) => void>>();
  /** Lo enviado por cada canal: el del panel y el de la pareja. */
  const sentOn = new Map<string, { to: string; msg: unknown }[]>([
    [FRIEND_PANEL_ID, []],
    [DUO_CHANNEL, []],
    [BATTLE_CHANNEL, []],
    [CHALLENGE_CHANNEL, []],
    [TRADE_CHANNEL, []],
  ]);
  const net: Network = {
    peers: () => peers,
    onPeers: (cb): Disposable => (peerCbs.add(cb), { dispose: () => peerCbs.delete(cb) }),
    channel: (id) => ({
      send: (to, msg) => void sentOn.get(id)!.push({ to, msg: JSON.parse(JSON.stringify(msg)) }),
      on: (cb): Disposable => {
        const set = msgCbs.get(id) ?? new Set();
        msgCbs.set(id, set.add(cb));
        return { dispose: () => set.delete(cb) };
      },
    }),
  };
  return {
    net,
    sent: sentOn.get(FRIEND_PANEL_ID)!,
    duoSent: sentOn.get(DUO_CHANNEL)!,
    tradeSent: sentOn.get(TRADE_CHANNEL)!,
    trade: (msg: unknown, from = 'p1') => msgCbs.get(TRADE_CHANNEL)?.forEach((cb) => cb(from, msg)),
    challengeSent: sentOn.get(CHALLENGE_CHANNEL)!,
    battleSent: sentOn.get(BATTLE_CHANNEL)!,
    challenge: (msg: unknown, from = 'p1') => msgCbs.get(CHALLENGE_CHANNEL)?.forEach((cb) => cb(from, msg)),
    receiveBattle: (from: string, msg: unknown) => msgCbs.get(BATTLE_CHANNEL)?.forEach((cb) => cb(from, msg)),
    setPeers: (p: RoomPeer[]) => ((peers = p), peerCbs.forEach((cb) => cb(p))),
    receive: (from: string, msg: unknown) => msgCbs.get(FRIEND_PANEL_ID)?.forEach((cb) => cb(from, msg)),
    receiveDuo: (from: string, msg: unknown) => msgCbs.get(DUO_CHANNEL)?.forEach((cb) => cb(from, msg)),
  };
}

/** Una partida de SoulSilver con su historia, sin jefes vencidos. */
const lira = { story: 'hgss', name: 'Lira', trainerId: 1 };
const eco = { story: 'hgss', name: 'Eco', trainerId: 2 };
const fakeStory = (game: { started: boolean; waits?: string }): Story => ({
  pending: () => (game.waits ? [{ boss: { key: 'gym-byron', name: 'Acerón' }, place: game.waits }] : []),
  run: () => (game.started ? lira : unavailable('En la pantalla de título')),
  beaten: () => [],
  boss: () => null,
  trainers: () => [],
  saved: () => ({ beaten: [], trainers: [] }),
  catchUp: () => [],
});

/** La consola y el código de un juego de cada motor. */
const ROMS: Record<string, readonly [systemId: string, gameCode: string]> = {
  'pokemon-gen3': ['gba', 'BPES'],
  'pokemon-gen4': ['nds', 'IPGS'],
  'pokemon-gen5': ['nds', 'IRBS'],
  'pokemon-gen6': ['3ds', 'EKJA'],
};

const NOT_YET = 'Todavía no está hecho para este juego';

function setup({
  locale = 'es' as Locale,
  gameId = null as string | null,
  engineId = 'pokemon-gen4',
  talk = null as FriendInteraction | null,
  player = null as PlayerBattle | null,
  noPlayer = '',
  trade = null as Trade | null,
  noTrade = NOT_YET,
  story = false,
  sprites = false,
  names = false,
  places = null as Record<number, string> | null,
  duel = null as DuoBattle | null,
} = {}) {
  const posted: FriendPanelMsg[] = [];
  let fromUi: (m: unknown) => void = () => {};
  const bridge: UiBridge = {
    channel: <M>() => ({
      post: (m: M) => void posted.push(m as FriendPanelMsg),
      on: (cb: (m: M) => void) => ((fromUi = cb as (m: unknown) => void), { dispose() {} }),
    }),
  };
  const room = fakeNetwork();
  const ports = new PortRegistry();
  ports.set(UI_BRIDGE, bridge);
  ports.set(NETWORK, room.net);
  const events = new EventBus<CoreEvents>();
  const ctx: SessionContext = {
    locale,
    rom: { sha1: 'x', header: { title: 'T', gameCode: ROMS[engineId][1] }, systemId: ROMS[engineId][0] },
    match: gameId === null ? null : { gameId, engineId, level: 'exact', versionId: null, label: 'El mío' },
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
  /** Con `started` a false, el juego vuelve a la pantalla de título. */
  const playing: { started: boolean; waits?: string } = { started: true };
  if (sprites) ctx.capabilities.provide(SPRITES, { icon: async (l) => ({ width: 1, height: 1, rgba: new Uint8Array([l.species, 0, 0, 255]) }) }, 'engine');
  const asked: number[] = [];
  const text: GameText = {
    names: async (kind) => [kind + '0', kind + '1'],
    ...(places ? { place: async (map: number) => (asked.push(map), places[map] ?? null) } : {}),
  };
  if (names || places) ctx.capabilities.provide(GAME_TEXT, text, 'engine');
  if (talk) ctx.capabilities.provide(FRIEND_INTERACTION, talk, 'engine');
  if (player) ctx.capabilities.provide(PLAYER_BATTLE, player, 'engine');
  if (noPlayer) ctx.capabilities.provide(PLAYER_BATTLE, unavailable(noPlayer), 'engine');
  ctx.capabilities.provide(TRADE, trade ?? unavailable(noTrade), 'engine');
  if (duel) ctx.capabilities.provide(DUO_BATTLE, duel, 'engine');
  if (story) ctx.capabilities.provide(STORY, fakeStory(playing), 'engine');
  let count = 0;
  const frames = (n: number) => {
    for (let i = 0; i < n; i++) events.emit('frame', ++count);
  };
  friendPanelLogic.activate(ctx);
  return { ...room, posted, mine, playing, frames, asked, text, last: () => posted.at(-1)!, ui: (m: unknown) => fromUi(m) };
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

// ADR 0015: una app anterior descarta el estado entero si no entiende un Pokémon. Con `party` a null ve el resto.
describe('friendPanelLogic: un equipo de la 5.ª generación', () => {
  const snivy = partyMon({ generation: 5, pid: 9, species: 495, nickname: 'Snivy', level: 5, hp: 20, maxHp: 20 });
  const { nature, form, stats, ivs, evs } = snivy;
  const snivyWire = { generation: 5, pid: 9, species: 495, nickname: 'Snivy', level: 5, hp: 20, maxHp: 20, details: { nature, form, stats, ivs, evs } };

  test('se manda aparte, y en el sitio de siempre va null', () => {
    const s = setup();
    s.mine.party = [snivy];
    s.frames(10);
    expect(s.sent).toEqual([{ to: '*', msg: { ...state(herePosition, null), party5: [snivyWire] } }]);
  });

  test('el de un amigo de la misma generación se enseña', () => {
    const s = setup({ gameId: 'black', engineId: 'pokemon-gen5' });
    s.setPeers([{ ...pablo, game: { ...game, engineId: 'pokemon-gen5', versionId: 'white-es' } }]);
    s.receive('p1', { ...state(null, null), party5: [snivyWire] });
    expect(s.last().friends[0]).toMatchObject({ party: [snivyWire], otherGame: true });
    expect(s.last().friends[0].otherGeneration).toBeUndefined();
  });

  // #364: entre generaciones solo sirve el chat.
  describe('con alguien de otra generación', () => {
    const white: RoomPeer = { ...pablo, game: { ...game, engineId: 'pokemon-gen5', versionId: 'white-es', label: 'Blanco' } };
    const only = {
      id: 'p1',
      name: 'Pablo',
      game: 'Blanco',
      otherGeneration: true,
      party: { reason: 'Juega a otra generación: solo podéis hablar por el chat' },
    };

    test('solo su nombre, su juego y el aviso, desde que entra y aunque mande su estado', () => {
      const s = setup({ gameId: 'soul-silver', story: true });
      s.setPeers([white]);
      expect(s.last().friends).toEqual([only]);
      s.receive('p1', { ...state(herePosition, null), party5: [snivyWire], place: 'Ciudad Gres' });
      expect(s.last().friends).toEqual([only]);
    });

    test('no se le manda el estado al entrar, ni el de la pareja', () => {
      const s = setup({ gameId: 'soul-silver', story: true });
      s.frames(60);
      const [panel, duo] = [s.sent.length, s.duoSent.length];
      s.setPeers([white]);
      expect(s.sent).toHaveLength(panel);
      expect(s.duoSent).toHaveLength(duo);
    });

    test('si cambia de juego sin salir, su tarjeta cambia con él, sin lo que mandó con el otro', () => {
      const s = setup({ gameId: 'soul-silver' });
      s.frames(10);
      s.setPeers([pablo]);
      s.receive('p1', state(null, [cyndaquil]));
      s.setPeers([white]);
      expect(s.last().friends).toEqual([only]);
      s.receive('p1', { ...state(null, null), party5: [snivyWire] });
      const before = s.sent.length;
      s.setPeers([pablo]);
      expect(s.last().friends[0]).toMatchObject({ party: { reason: 'Aún no ha enviado datos' } });
      expect(s.last().friends[0].otherGeneration).toBeUndefined();
      expect(s.sent.slice(before)).toEqual([{ to: 'p1', msg: state(herePosition, [chikoritaWire]) }]);
      s.receive('p1', state(null, [cyndaquil]));
      expect(s.last().friends[0].party).toEqual([cyndaquil]);
    });

    test('sin motor en su anuncio, se sabe por su equipo, y no se olvida al cambiar la sala', () => {
      const s = setup({ gameId: 'soul-silver' });
      const unknown = { ...white, game: { ...white.game!, engineId: null, versionId: null } };
      s.setPeers([unknown]);
      expect(s.last().friends[0].otherGeneration).toBeUndefined();
      s.receive('p1', { ...state(null, null), party5: [snivyWire] });
      expect(s.last().friends).toEqual([only]);
      s.setPeers([unknown, { ...pablo, id: 'p2' }]);
      expect(s.last().friends[0]).toEqual(only);
    });

    test('un juego de otra familia conserva su motivo', () => {
      const s = setup({ gameId: 'soul-silver' });
      s.setPeers([{ ...pablo, game: { ...game, familyId: 'zelda', engineId: 'zelda-ds' } }]);
      expect(s.last().friends[0].party).toEqual({ reason: 'Juega a un juego de otra familia' });
    });
  });

  test.each([
    ['no es una lista', 'x'],
    ['más de seis', Array(7).fill(snivyWire)],
    ['uno que no cuadra', [{ ...snivyWire, species: 650 }]],
    ['uno de la 4.ª generación', [chikoritaWire]],
  ])('%s: no se entiende', (_why, party5) => {
    const s = setup();
    s.setPeers([pablo]);
    s.receive('p1', { ...state(null, null), party5 });
    expect(s.last().friends[0].party).toEqual({ reason: 'Ha enviado datos que no se entienden' });
  });

  test('uno de la 5.ª en el sitio de los de la 4.ª tampoco se entiende', () => {
    const s = setup();
    s.setPeers([pablo]);
    s.receive('p1', state(null, [snivyWire]));
    expect(s.last().friends[0].party).toEqual({ reason: 'Ha enviado datos que no se entienden' });
  });
});

/** Deja que terminen las lecturas de la ROM que hay en marcha. */
const settle = () => new Promise((r) => setTimeout(r, 0));

describe('friendPanelLogic: el sitio donde está cada uno (#135)', () => {
  test('manda el nombre de su sitio, sacado de su ROM, y lo renueva al cambiar de mapa', async () => {
    const s = setup({ places: { 61: 'Ciudad Malva', 62: 'Ruta 32' } });
    s.frames(10);
    await settle();
    s.frames(10);
    expect(s.sent.at(-1)).toEqual({ to: '*', msg: { ...state(herePosition, [chikoritaWire]), place: 'Ciudad Malva' } });
    s.mine.position = { world: 'johto', mapId: 62, x: 1, y: 1 };
    s.frames(10);
    await settle();
    s.frames(10);
    expect(s.sent.at(-1)).toEqual({ to: '*', msg: { ...state({ ...herePosition, mapId: 62, x: 1, y: 1 }, [chikoritaWire]), place: 'Ruta 32' } });
  });

  test('al entrar en un mapa nuevo espera a tener su nombre: el amigo no ve desaparecer el sitio un momento', async () => {
    const s = setup({ places: { 61: 'Ciudad Malva', 62: 'Ruta 32' } });
    s.frames(10);
    await settle();
    s.frames(10);
    s.mine.position = { world: 'johto', mapId: 62, x: 1, y: 1 };
    s.frames(10);
    await settle();
    s.frames(10);
    expect(s.sent.map((m) => (m.msg as { place?: string }).place)).toEqual(['Ciudad Malva', 'Ruta 32']);
  });

  test('si el nombre no llega, no espera más de 6 lecturas: manda sin él', () => {
    const s = setup({ names: true });
    // Un motor cuyo `place` no contesta nunca.
    s.text.place = () => new Promise(() => {});
    s.frames(60);
    expect(s.sent).toEqual([]);
    s.frames(10);
    expect(s.sent).toEqual([{ to: '*', msg: state(herePosition, [chikoritaWire]) }]);
  });

  test('pregunta una vez por cada mapa, aunque vuelva a él o ande dentro', async () => {
    const s = setup({ places: { 61: 'Ciudad Malva', 62: 'Ruta 32' } });
    for (const [mapId, x] of [
      [61, 4],
      [61, 5],
      [62, 1],
      [61, 4],
    ]) {
      s.mine.position = { world: 'johto', mapId, x, y: 8 };
      s.frames(10);
      await settle();
    }
    expect(s.asked).toEqual([61, 62]);
  });

  test('sin el nombre (sin GAME_TEXT, un motor sin `place`, un sitio sin nombre o sin posición), no lo manda', async () => {
    for (const s of [setup(), setup({ names: true }), setup({ places: {} })]) {
      s.frames(10);
      await settle();
      s.frames(10);
      expect(s.sent.at(-1)?.msg).toEqual(state(herePosition, [chikoritaWire]));
    }
    const s = setup({ places: { 61: 'Ciudad Malva' } });
    s.mine.position = null;
    s.frames(10);
    await settle();
    s.frames(10);
    expect(s.sent.at(-1)?.msg).toEqual(state(null, [chikoritaWire]));
  });

  test('el de un amigo llega a la interfaz tal cual lo manda, en su idioma', () => {
    const s = setup();
    s.setPeers([pablo]);
    s.receive('p1', { ...state(herePosition, [cyndaquil]), place: 'Route 31' });
    expect(s.last().friends[0]).toMatchObject({ place: 'Route 31', party: [cyndaquil] });
  });

  test('uno que no cuadra se descarta solo él; sin él (una app anterior), no hay sitio', () => {
    const s = setup();
    s.setPeers([pablo]);
    for (const place of ['', '   ', 'x'.repeat(41), 'Ruta\u202e31', 31, null, ['Ruta 31']]) {
      s.receive('p1', { ...state(herePosition, [cyndaquil]), place });
      expect(s.last().friends[0]).toEqual({ id: 'p1', name: 'Pablo', game: game.label, party: [cyndaquil] });
    }
    s.receive('p1', state(herePosition, [cyndaquil]));
    expect(s.last().friends[0].place).toBeUndefined();
  });
});

describe('friendPanelLogic: lo que se muestra', () => {
  test('el detalle de la tarjeta de un amigo llega a la interfaz; uno que no cuadra se queda fuera sin perder el Pokémon', () => {
    const s = setup();
    s.frames(10);
    s.setPeers([pablo]);
    const details = chikoritaWire.details;
    s.receive(
      'p1',
      state(herePosition, [
        { ...cyndaquil, details: { ...details, stats: { ...details.stats, hp: 24 } } },
        { ...cyndaquil, pid: 9, details: { ...details, nature: 99 } },
      ]),
    );
    const party = s.last().friends[0].party as { pid: number; details?: unknown }[];
    expect(party.map((m) => m.pid)).toEqual([8, 9]);
    expect(party[0].details).toEqual({ ...details, stats: { ...details.stats, hp: 24 } });
    expect(party[1].details).toBeUndefined();
  });

  test('la habilidad de los Pokémon de un amigo llega a la interfaz (#318)', () => {
    const s = setup();
    s.frames(10);
    s.setPeers([pablo]);
    const details = { ...chikoritaWire.details, ability: 65 };
    s.receive('p1', state(herePosition, [{ ...chikoritaWire, details }]));
    expect(s.last().friends[0].party).toMatchObject([{ pid: 7, details: { ability: 65 } }]);
  });

  // Su posición sigue viajando (las versiones anteriores de la app la enseñan), pero son números internos del juego.
  test('el equipo de un amigo, sin su posición, esté en el mundo que esté', () => {
    const s = setup();
    s.frames(10);
    s.setPeers([pablo]);
    for (const world of ['johto', 'sinnoh']) {
      s.receive('p1', state({ ...herePosition, world }, [cyndaquil]));
      expect(s.last()).toEqual({ friends: [{ id: 'p1', name: 'Pablo', game: game.label, party: [cyndaquil] }] });
    }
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
    expect(s.last().friends[0]).toMatchObject({ party: { reason } });
  });

  test('antes de que mande nada, y si manda algo que no se entiende', () => {
    const s = setup();
    s.frames(10);
    s.setPeers([pablo]);
    expect(s.last().friends[0]).toMatchObject({ party: { reason: 'Aún no ha enviado datos' } });
    for (const bad of [null, 'basura', state(herePosition, 'x'), state({ ...herePosition, mapId: -1 }, []), { v: 2, position: null, party: null }]) {
      s.receive('p1', bad);
      expect(s.last().friends[0]).toMatchObject({ party: { reason: 'Ha enviado datos que no se entienden' } });
    }
    s.receive('p1', state(null, null));
    expect(s.last().friends[0]).toMatchObject({ party: { reason: 'Su equipo no está disponible' } });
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

describe('friendPanelLogic: los sprites (ADR 0035)', () => {
  const look = lookOf(chikorita);

  test('los que pide la interfaz salen de la ROM propia: por la sala no viaja nada', async () => {
    const s = setup({ sprites: true });
    await new Promise((r) => setTimeout(r, 0)); // los nombres de la activación
    const before = s.posted.length;
    s.ui({ t: 'sprites', looks: [look] });
    await new Promise((r) => setTimeout(r, 0));
    expect(s.posted.slice(before)).toEqual([{ t: 'sprite', key: spriteKey(look), sprite: { width: 1, height: 1, rgba: new Uint8Array([152, 0, 0, 255]) } }]);
    expect(s.sent).toEqual([]);
  });

  test('a los demás les llega si alguno de los tuyos es un huevo, para que lo dibujen', () => {
    const s = setup();
    s.mine.party = [{ ...chikorita, egg: true }];
    s.frames(10);
    expect((s.sent.at(-1)!.msg as { party: object[] }).party).toMatchObject([{ egg: true }]);
  });
});

describe('friendPanelLogic: los nombres del juego (ADR 0042)', () => {
  const namesMsg = { t: 'names', moves: ['move0', 'move1'], abilities: ['ability0', 'ability1'], items: ['item0', 'item1'] };
  const wait = () => new Promise((r) => setTimeout(r, 0));

  test('al activarse los manda sin que se los pidan', async () => {
    const s = setup({ names: true });
    await wait();
    expect(s.posted.filter((m) => (m as { t?: string }).t === 'names')).toEqual([namesMsg]);
  });

  test('los que pide la interfaz salen de la ROM propia: por la sala no viaja nada', async () => {
    const s = setup({ names: true });
    await wait();
    const before = s.posted.length;
    s.ui({ t: 'names' });
    await wait();
    expect(s.posted.slice(before)).toEqual([namesMsg]);
    expect(s.sent.every((m) => (m.msg as { t?: string }).t !== 'names')).toBe(true);
  });

  test('sin GAME_TEXT, contesta las tres listas a null', async () => {
    const s = setup();
    await wait();
    const before = s.posted.length;
    s.ui({ t: 'names' });
    await wait();
    expect(s.posted.slice(before)).toEqual([{ t: 'names', moves: null, abilities: null, items: null }]);
  });
});

describe('friendPanelLogic: la historia en pareja (ADR 0030 y 0031)', () => {
  const duoState = (run: unknown, partner: unknown = null) => ({ v: 1, t: 'state', run, partner, beaten: [], trainers: [] });

  /** Con tu partida de SoulSilver y Pablo en la sala con la suya. */
  const withPablo = () => {
    const s = setup({ story: true });
    s.frames(30);
    s.setPeers([pablo]);
    s.receiveDuo('p1', duoState(eco));
    return s;
  };

  test('a dónde hay que ir para seguir la historia llega a la ventana, aunque no haya pareja ni nadie en la sala', () => {
    const s = setup({ story: true });
    s.playing.waits = 'el gimnasio de Ciudad Canal';
    s.frames(60);
    expect(s.last().duo).toEqual({ asked: null, partner: null, pending: ['el gimnasio de Ciudad Canal'] });
    s.playing.waits = undefined;
    s.frames(60);
    expect(s.last()).not.toHaveProperty('duo');
  });

  test('lo que hay que contar un momento sale como notificación, fuera del estado del panel', () => {
    const s = setup({ story: true });
    s.playing.waits = 'el gimnasio de Ciudad Canal';
    s.frames(60);
    expect(s.posted.filter((m) => 'notice' in (m as object))).toEqual([
      { notice: 'Para seguir la historia, entra en el gimnasio de Ciudad Canal y vuelve a salir.' },
    ]);
  });

  test('sin la historia de la partida (otro juego), ni manda nada por su canal ni hay botones', () => {
    const s = setup();
    s.frames(60);
    s.setPeers([pablo]);
    s.receiveDuo('p1', duoState(eco));
    expect(s.duoSent).toEqual([]);
    expect(s.last().friends[0]).not.toHaveProperty('duo');
    expect(s.last()).not.toHaveProperty('duo');
  });

  test('con una partida de HG/SS manda su estado, y junto a quien también puede sale el botón', () => {
    const s = withPablo();
    expect(s.duoSent).toContainEqual({ to: '*', msg: { ...duoState(lira), saved: { beaten: [], trainers: [] } } });
    expect(s.last().friends[0].duo).toEqual({ state: 'none' });
  });

  test('pedirlo desde la ventana manda la petición y deja al amigo esperando', () => {
    const s = withPablo();
    s.ui({ t: 'duo-ask', id: 'p1' });
    expect(s.duoSent.at(-1)).toEqual({ to: 'p1', msg: { v: 1, t: 'ask' } });
    expect(s.last().friends[0].duo).toEqual({ state: 'asking' });
    s.ui({ t: 'duo-cancel' });
    expect(s.duoSent.at(-1)).toEqual({ to: 'p1', msg: { v: 1, t: 'cancel' } });
  });

  test('la pregunta de otro llega a la ventana, y aceptar os empareja', () => {
    const s = withPablo();
    s.receiveDuo('p1', { v: 1, t: 'ask' });
    expect(s.last().duo).toEqual({ asked: { id: 'p1', name: 'Pablo' }, partner: null });
    s.ui({ t: 'duo-answer', yes: true });
    expect(s.duoSent.at(-1)).toEqual({ to: 'p1', msg: { v: 1, t: 'answer', yes: true, taken: false } });
    expect(s.last().friends[0].duo).toEqual({ state: 'partner' });
    expect(s.last().duo).toEqual({ asked: null, partner: { name: 'Pablo', here: true, noWild: true } });
  });

  test('si vuelves a la pantalla de título con la pregunta abierta, el diálogo se cierra y el otro lo sabe', () => {
    const s = withPablo();
    s.receiveDuo('p1', { v: 1, t: 'ask' });
    expect(s.last().duo?.asked).toEqual({ id: 'p1', name: 'Pablo' });
    s.playing.started = false;
    s.frames(30);
    expect(s.last().duo?.asked).toBeUndefined();
    expect(s.duoSent).toContainEqual({ to: 'p1', msg: { v: 1, t: 'answer', yes: false, taken: false } });
  });

  test('deshacer la pareja desde la ventana se lo dice al otro', () => {
    const s = withPablo();
    s.receiveDuo('p1', { v: 1, t: 'ask' });
    s.ui({ t: 'duo-answer', yes: true });
    s.ui({ t: 'duo-end' });
    expect(s.duoSent.at(-1)).toEqual({ to: 'p1', msg: { v: 1, t: 'end' } });
    expect(s.last().friends[0].duo).toEqual({ state: 'none' });
  });

  test('lo que pide la ventana y no se entiende se ignora', () => {
    const s = withPablo();
    const before = s.duoSent.length;
    s.ui({ t: 'duo-ask' });
    s.ui({ t: 'duo-answer', yes: 'sí' });
    expect(s.duoSent).toHaveLength(before);
  });
});

describe('friendPanelLogic: los combates en pareja (ADR 0038 y 0057)', () => {
  /** El juego, retado por Roque cuando se diga. */
  const fakeDuel = (why: string | null = null) => {
    const log: string[] = [];
    let phase: ReturnType<DuoBattle['phase']> = 'idle';
    const duel: DuoBattle = {
      wildReady: () => false,
      available: () => (why ? unavailable(why) : true),
      expect: () => {},
      phase: () => phase,
      challenge: () => (phase === 'challenged' ? { trainers: [51], names: ['Roque'] } : null),
      fightAlone: () => void (log.push('a solas'), (phase = 'idle')),
      fightTogether: () => void (log.push('juntos'), (phase = 'fighting')),
      join: () => void (log.push('se une'), (phase = 'joining')),
      cancel: () => void (phase = 'idle'),
      partnerGone: () => void log.push('se ha ido'),
      exchange: () => [],
      outcome: () => null,
      moves: () => [{ pid: 9, name: 'BAYLEEF', move: 115, knows: [33, 235, 75, 77] }],
      learn: (_pid, move, instead) => void log.push(`aprende ${move} ${instead}`),
      alone: () => false,
      fightBeside: () => void (log.push('a su lado'), (phase = 'joining')),
    };
    return { duel, log, challenged: () => (phase = 'challenged') };
  };
  /** Pablo ya es tu pareja y puede unirse. */
  const paired = (why: string | null = null, change: (duel: DuoBattle) => void = () => undefined) => {
    const game = fakeDuel(why);
    change(game.duel);
    const s = setup({ story: true, duel: game.duel });
    s.frames(30);
    s.setPeers([pablo]);
    s.receiveDuo('p1', { v: 1, t: 'state', run: eco, partner: null, beaten: [], trainers: [] });
    s.receiveDuo('p1', { v: 1, t: 'ask' });
    s.ui({ t: 'duo-answer', yes: true });
    s.receiveDuo('p1', { v: 1, t: 'state', run: eco, partner: lira, beaten: [], trainers: [] });
    s.frames(1);
    s.receiveBattle('p1', { v: 1, t: 'ready', able: true, battle: null });
    return { ...s, game };
  };

  test('cuando te retan, se le pregunta a la pareja, y la ventana enseña la espera', () => {
    const s = paired();
    expect(s.battleSent).toContainEqual({ to: 'p1', msg: { v: 1, t: 'ready', able: true, battle: null } });
    s.game.challenged();
    s.frames(1);
    expect(s.battleSent).toContainEqual({ to: 'p1', msg: expect.objectContaining({ t: 'invite', trainers: [51], names: ['Roque'] }) as unknown });
    expect(s.last().duo?.battle).toEqual({ state: 'waiting', coming: false });
    s.ui({ t: 'battle-alone' });
    expect(s.game.log).toEqual(['a solas']);
  });

  test('la pregunta de la pareja sale en la ventana, y «siempre» se puede quitar', () => {
    const s = paired();
    s.receiveBattle('p1', { v: 1, t: 'invite', battle: 'ab', trainers: [51], names: ['Roque'] });
    expect(s.last().duo?.battle).toEqual({ state: 'asked', names: ['Roque'] });
    s.ui({ t: 'battle-answer', yes: true, always: true });
    expect(s.game.log).toEqual(['se une']);
    expect(s.last().duo?.partner).toMatchObject({ always: true });
    s.ui({ t: 'battle-ask-first' });
    expect(s.last().duo?.partner).not.toHaveProperty('always');
  });

  test('en un juego sin combates en pareja, la ventana sabe que tampoco hay salvajes en pareja', () => {
    expect(paired().last().duo?.partner).not.toHaveProperty('noWild');
    const s = setup({ story: true });
    s.frames(30);
    s.setPeers([pablo]);
    s.receiveDuo('p1', { v: 1, t: 'state', run: eco, partner: null, beaten: [], trainers: [] });
    s.receiveDuo('p1', { v: 1, t: 'ask' });
    s.ui({ t: 'duo-answer', yes: true });
    expect(s.last().duo?.partner).toMatchObject({ noWild: true });
  });

  test('un juego con combates contra entrenadores pero sin salvajes en pareja tampoco ofrece unirse a ellos', () => {
    const s = paired(null, (duel) => delete duel.wildReady);
    expect(s.last().duo?.partner).toMatchObject({ noWild: true });
    expect(s.last().duo?.partner).not.toHaveProperty('noBattles');
  });

  test('si esta versión no permite los combates, el panel lo dice junto a la pareja', () => {
    const s = paired('Esta versión del juego no permite los combates en pareja');
    s.frames(2);
    expect(s.last().duo?.partner).toMatchObject({ noBattles: 'Esta versión del juego no permite los combates en pareja' });
  });

  test('a quien no es tu pareja no se le hace caso', () => {
    const s = paired();
    s.setPeers([pablo, { ...pablo, id: 'p2', name: 'Otro' }]);
    s.receiveBattle('p2', { v: 1, t: 'invite', battle: 'ab', trainers: [51], names: ['Roque'] });
    expect(s.last().duo?.battle?.state).not.toBe('asked');
  });

  test('si la pareja te espera ante un miembro que aún tienes por delante, el panel lo avisa y puedes unirte desde aquí', () => {
    const s = paired();
    s.game.duel.ahead = () => ['league-koga'];
    s.receiveBattle('p1', { v: 1, t: 'invite', battle: 'ab', trainers: [247], names: ['Koga'], seat: 'league-koga' });
    expect(s.last().duo?.battle?.state).not.toBe('asked'); // sin diálogo: puede seguir jugando
    expect(s.last().duo?.awaits).toEqual({ names: ['Koga'], join: true });
    s.ui({ t: 'battle-join-now' });
    expect(s.game.log).toEqual(['se une']);
    expect(s.last().duo).not.toHaveProperty('awaits');
  });

  test('el movimiento que se olvida va al juego, y lo que no cuadra se ignora', () => {
    const s = paired();
    s.ui({ t: 'battle-learn', instead: 7 });
    s.ui({ t: 'battle-learn', instead: 2 });
    s.ui({ t: 'battle-learn', instead: null });
    expect(s.game.log).toEqual(['aprende 115 2', 'aprende 115 null']);
  });
});

test('el anuncio de reto exige capacidad y juego compatible, sin pareja ni cambios en el canal antiguo', () => {
  const older = setup();
  older.setPeers([pablo]);
  expect(older.challengeSent).toEqual([]);
  const status = { format: 'pk4' as const, rules: 'hgss', fighters: 2, money: 123, busy: null as string | null };
  const s = setup({
    player: {
      status: () => status,
      reserve: () => null,
      prepare: () => false,
      start() {},
      cancel() {},
      exchange: () => [],
      surrender() {},
      opponentLeft() {},
      outcome: () => null,
    },
  });
  s.setPeers([pablo, { ...pablo, id: 'sin', game: null }, { ...pablo, id: 'viejo', game: { ...game, familyWire: 0 } }]);
  s.frames(5);
  expect(s.challengeSent).toHaveLength(1);
  expect(s.challengeSent[0]).toMatchObject({ to: 'p1', msg: { t: 'ready', you: 'p1', status } });
  status.busy = 'Menú';
  s.frames(2);
  expect(s.challengeSent).toHaveLength(2);
  expect(s.battleSent).toEqual([]);
  expect(s.sent).toEqual([]);
});

describe('friendPanelLogic: los combates a solas (ADR 0047)', () => {
  const NORMAL = { difficulty: 'Normal', bosses: null, trainers: null };
  const harder = { difficulty: 'Harder', bosses: 2, trainers: null };
  /** Un motor con dificultad: apunta los ajustes a solas que recibe. */
  const withDifficulty = (solo = true) => {
    const got: unknown[] = [];
    const duel: DuoBattle = {
      available: () => true,
      expect: () => {},
      phase: () => 'idle',
      challenge: () => null,
      fightAlone: () => {},
      fightTogether: () => {},
      join: () => {},
      cancel: () => {},
      partnerGone: () => {},
      exchange: () => [],
      outcome: () => null,
      moves: () => [],
      learn: () => {},
      alone: () => false,
      fighterLevel: () => 14,
      ...(solo ? { soloSettings: (s) => void got.push(s) } : {}),
    };
    return { duel, got };
  };

  test('sin pareja, la ventana recibe los propios (de fábrica, el juego tal cual) y los cambia; el motor los recibe', () => {
    const { duel, got } = withDifficulty();
    const s = setup({ story: true, duel });
    s.frames(31);
    expect(s.last().solo).toEqual(NORMAL);
    expect(got.at(-1)).toEqual(NORMAL);
    s.ui({ t: 'solo-settings', settings: harder });
    expect(s.last().solo).toEqual(harder);
    s.frames(1);
    expect(got.at(-1)).toEqual(harder);
    s.ui({ t: 'solo-settings', settings: { difficulty: 'Imposible', bosses: null, trainers: null } });
    expect(s.last().solo).toEqual(harder);
  });

  test('la partida se mira en el fotograma 22 de cada 30, no a la vez que los demás paneles', () => {
    const { duel, got } = withDifficulty();
    const s = setup({ story: true, duel });
    s.frames(22); // el motor recibe sus ajustes en el fotograma siguiente
    expect(got.at(-1) ?? null).toBeNull();
    s.frames(1);
    expect(got.at(-1)).toEqual(NORMAL);
  });

  test('con pareja no salen los propios: el motor recibe los de la pareja', () => {
    const { duel, got } = withDifficulty();
    const s = setup({ story: true, duel });
    s.frames(30);
    s.ui({ t: 'solo-settings', settings: harder });
    s.setPeers([pablo]);
    s.receiveDuo('p1', { v: 1, t: 'state', run: eco, partner: null, beaten: [], trainers: [] });
    s.receiveDuo('p1', { v: 1, t: 'ask' });
    s.ui({ t: 'duo-answer', yes: true });
    s.frames(1);
    expect(s.last()).not.toHaveProperty('solo');
    expect(s.last().duo?.partner?.settings).toEqual({ difficulty: 'Normal', bosses: -2, trainers: -2 });
    expect(got.at(-1)).toEqual({ difficulty: 'Normal', bosses: -2, trainers: -2 });
  });

  test('sin historia, o con un motor sin ajustes a solas, ni apartado ni petición', () => {
    const plain = withDifficulty(false);
    const s = setup({ story: true, duel: plain.duel });
    s.frames(30);
    expect(s.last()).not.toHaveProperty('solo');
    s.ui({ t: 'solo-settings', settings: harder });
    expect(s.last()).not.toHaveProperty('solo');

    const { duel, got } = withDifficulty();
    const other = setup({ duel });
    other.frames(30);
    expect(other.last()).not.toHaveProperty('solo');
    expect(got.at(-1)).toBeNull();
  });
});

function readyRoom(talk: FriendInteraction | null = null, gameId: string | null = null, trade: Trade | null = null) {
  const status = { format: 'pk4' as const, rules: 'hgss', fighters: 2, money: 500, busy: null };
  const s = setup({
    gameId,
    talk,
    trade,
    player: {
      status: () => status,
      reserve: () => null,
      prepare: () => false,
      start() {},
      cancel() {},
      exchange: () => [],
      surrender() {},
      opponentLeft() {},
      outcome: () => null,
    },
  });
  s.setPeers([pablo]);
  const hello = { v: 1, t: 'ready', source: 'other', you: 'me', revision: 1, status: { ...status, money: 350 } };
  s.challenge(hello);
  s.frames(10);
  return { ...s, hello };
}

test('los motivos salen en el idioma de la sesión', () => {
  const s = setup({ locale: 'en' });
  const why = (peer: RoomPeer) => (s.setPeers([peer]), s.last().friends[0].party);
  expect(why({ ...pablo, game: null })).toEqual({ reason: 'No game loaded' });
  expect(why({ ...pablo, game: { ...game, familyWire: 9 } })).toEqual({ reason: 'Their app uses another Pokémon data format (version 9)' });
  expect(why(pablo)).toEqual({ reason: "They haven't sent any data yet" });
  s.receive('p1', 'raro');
  expect(s.last().friends[0].party).toEqual({ reason: "They sent data the app can't understand" });
});

test('Retar sin interacción respeta el saldo menor y el bloqueo posterior', () => {
  const s = readyRoom();
  expect(s.last().friends[0]?.challenge).toEqual({ max: 350, double: true, reason: null });
  s.ui({ t: 'challenge-open', id: 'p1' });
  expect(s.last().dialog).toEqual({ peer: 'p1', step: 'options' });
  s.challenge({ ...s.hello, revision: 2, status: { ...s.hello.status, busy: 'Menú' } });
  s.frames(10);
  expect(s.last().friends[0]?.challenge?.reason).toBe('Menú');
  s.ui({ t: 'challenge-send', id: 'p1', options: { wager: 0, exp: false, double: false } });
  expect(s.challengeSent.at(-1)?.msg).not.toMatchObject({ t: 'offer' });
});

describe('si cambia a otra generación con su diálogo abierto (#364), se cierra y se puede retar a otro', () => {
  const gen5 = { ...pablo, game: { ...game, engineId: 'pokemon-gen5' } };
  const ana = { ...pablo, id: 'p2', name: 'Ana' };

  test('en las opciones de Retar', () => {
    const s = readyRoom(null, 'soul-silver');
    s.ui({ t: 'challenge-open', id: 'p1' });
    s.setPeers([gen5, ana]);
    expect(s.last().dialog).toBeUndefined();
    s.ui({ t: 'challenge-open', id: 'p1' });
    expect(s.last().dialog).toBeUndefined();
    s.ui({ t: 'challenge-open', id: 'p2' });
    expect(s.last().dialog).toEqual({ peer: 'p2', step: 'options' });
  });

  test('en el menú de hablar con él', () => {
    const talk = {
      peer: null as string | null,
      listen: () => true,
      cancel() {
        this.peer = null;
      },
    };
    const s = readyRoom(talk, 'soul-silver');
    talk.peer = 'p1';
    s.frames(10);
    expect(s.last().dialog).toEqual({ peer: 'p1', step: 'menu', noTrades: NOT_YET });
    s.setPeers([gen5, ana]);
    expect(s.last().dialog).toBeUndefined();
    expect(talk.peer).toBeNull();
  });
});

test('A abre Combate, suelta la pausa y permite enviar y cancelar el mismo reto', () => {
  const talk = {
    peer: null as string | null,
    listen: () => true,
    cancel() {
      this.peer = null;
    },
  };
  const s = readyRoom(talk);
  talk.peer = 'p1';
  s.frames(10);
  expect(s.last().dialog).toEqual({ peer: 'p1', step: 'menu', noTrades: NOT_YET });
  s.ui({ t: 'challenge-open', id: 'p1' });
  expect(talk.peer).toBeNull();
  const options = { wager: 350, exp: true, double: true };
  s.ui({ t: 'challenge-send', id: 'p1', options });
  expect(s.challengeSent.at(-1)?.msg).toMatchObject({ t: 'offer', options });
  expect(s.last().dialog).toMatchObject({ step: 'outgoing', options });
  const d = s.last().dialog;
  if (d?.step !== 'outgoing') throw new Error('Falta el reto');
  s.ui({ t: 'challenge-close', id: 'p1', token: 'anterior' });
  expect(s.last().dialog).toEqual(d);
  s.ui({ t: 'challenge-close', id: 'p1', token: d.token });
  expect(s.last().dialog).toBeUndefined();
});

test('sin combates entre jugadores, A abre el menú con el motivo y solo se puede cerrar', () => {
  const talk = {
    peer: null as string | null,
    listened: 0,
    listen() {
      return ++this.listened > 0;
    },
    cancel() {
      this.peer = null;
    },
  };
  const s = setup({ talk, noPlayer: 'Todavía no está hecho para este juego' });
  s.frames(10);
  expect(talk.listened).toBe(0); // sin nadie en la sala, la A es la de siempre
  s.setPeers([pablo]);
  s.frames(20);
  expect(talk.listened).toBe(1);
  expect(s.last().dialog).toBeUndefined();
  talk.peer = 'p1';
  s.frames(10);
  const menu = { peer: 'p1', step: 'menu', reason: NOT_YET, noTrades: NOT_YET };
  expect(s.last().dialog).toEqual(menu);
  s.ui({ t: 'challenge-open', id: 'p1' });
  expect(s.last().dialog).toEqual(menu);
  expect(talk.peer).toBe('p1');
  s.ui({ t: 'challenge-close', id: 'p1' });
  expect(talk.peer).toBeNull();
  expect(s.last().dialog).toBeUndefined();
  expect(s.challengeSent).toEqual([]);
});

test('una respuesta tardía no acepta el reto de otro jugador con el mismo identificador remoto', () => {
  const s = readyRoom();
  s.setPeers([pablo, { ...pablo, id: 'p2', name: 'Ana' }]);
  s.challenge(s.hello, 'p2');
  const offer = (id: string, wager: number) => {
    const ready = s.challengeSent.find((m) => m.to === id)?.msg as { source: string };
    const route = { v: 1, source: 'other', owner: 'other', target: ready.source, n: 1 };
    s.challenge({ ...route, t: 'offer', options: { wager, double: false, exp: false } }, id);
    return route;
  };
  const first = offer('p1', 0);
  const d = s.last().dialog;
  if (d?.step !== 'incoming') throw new Error('Falta el reto');
  s.challenge({ ...first, t: 'cancel' });
  offer('p2', 300);
  s.ui({ t: 'challenge-answer', token: d.token, yes: true });
  expect(s.last().dialog).toMatchObject({ step: 'incoming', peer: 'p2', options: { wager: 300 } });
});

describe('lo que aprende el equipo de un amigo (ADR 0066)', () => {
  test('la lista sale de la ROM propia', async () => {
    const s = setup();
    s.ui({ t: 'learnset', species: 155, form: 0 });
    await settle();
    expect(s.posted).toContainEqual({ t: 'learnset', species: 155, form: 0, moves: null });
  });

  test.each([
    ['el mismo, aunque sea otra versión', 'soul-silver', 'soul-silver-es', undefined],
    ['otro', 'platinum', 'soul-silver-es', true],
    ['otro cuyo nombre empieza igual', 'soul', 'soul-silver-es', true],
    ['una versión sin reconocer: no se sabe', 'platinum', null, undefined],
  ])('juega a %s', (_, gameId, versionId, otherGame) => {
    const s = setup({ gameId });
    s.setPeers([{ ...pablo, game: { ...game, versionId } }]);
    expect(s.last().friends[0].otherGame).toBe(otherGame);
  });
});

test('los estados de DS conservan cada byte al añadir Kalos', () => {
  const s = setup();
  s.mine.position = null;
  s.frames(10);
  expect(JSON.stringify(s.sent[0].msg)).toBe(
    '{"v":1,"position":null,"party":[{"pid":7,"species":152,"nickname":"CHIKORITA","level":5,"hp":20,"maxHp":20,"details":{"nature":7,"form":0,"stats":{"hp":20,"atk":10,"def":10,"spa":10,"spd":10,"spe":10},"ivs":{"hp":0,"atk":0,"def":0,"spa":0,"spd":0,"spe":0},"evs":{"hp":0,"atk":0,"def":0,"spa":0,"spd":0,"spe":0}}}]}',
  );
  s.mine.party = [{ ...chikorita, generation: 5 }];
  s.frames(10);
  expect(JSON.stringify(s.sent[1].msg)).toBe(
    '{"v":1,"position":null,"party":null,"party5":[{"generation":5,"pid":7,"species":152,"nickname":"CHIKORITA","level":5,"hp":20,"maxHp":20,"details":{"nature":7,"form":0,"stats":{"hp":20,"atk":10,"def":10,"spa":10,"spd":10,"spe":10},"ivs":{"hp":0,"atk":0,"def":0,"spa":0,"spd":0,"spe":0},"evs":{"hp":0,"atk":0,"def":0,"spa":0,"spd":0,"spe":0}}}]}',
  );
});

test('Kalos usa solo party6 y sin motor se distingue de ambas generaciones de DS', () => {
  const s = setup({ gameId: 'x', engineId: 'pokemon-gen6' });
  s.mine.position = null;
  s.mine.party = [{ ...chikorita, generation: 6, species: 653, nickname: 'Fennekin' }];
  s.frames(10);
  const msg = s.sent[0].msg;
  const party6 = [{ ...chikoritaWire, generation: 6, species: 653, nickname: 'Fennekin' }];
  expect(msg).toEqual({ ...state(null, null), party6 });
  expect(JSON.stringify(msg)).toBe(
    '{"v":1,"position":null,"party":null,"party6":[{"generation":6,"pid":7,"species":653,"nickname":"Fennekin","level":5,"hp":20,"maxHp":20,"details":{"nature":7,"form":0,"stats":{"hp":20,"atk":10,"def":10,"spa":10,"spd":10,"spe":10},"ivs":{"hp":0,"atk":0,"def":0,"spa":0,"spd":0,"spe":0},"evs":{"hp":0,"atk":0,"def":0,"spa":0,"spd":0,"spe":0}}}]}',
  );
  const peer = { ...pablo, game: { ...game, engineId: null, versionId: null } };
  s.setPeers([peer]);
  s.receive('p1', msg);
  expect(s.last().friends[0].party).toEqual(party6);
  for (const engineId of ['pokemon-gen4', 'pokemon-gen5']) {
    const ds = setup({ engineId });
    ds.setPeers([peer]);
    ds.receive('p1', msg);
    expect(ds.last().friends[0]).toMatchObject({ otherGeneration: true, party: { reason: expect.stringContaining('chat') } });
    if (engineId === 'pokemon-gen5') ds.mine.party = [{ ...chikorita, generation: 5 }];
    ds.frames(10);
    s.receive('p1', ds.sent.at(-1)!.msg);
    expect(s.last().friends[0].otherGeneration).toBe(true);
  }
  for (const bad of [{ party: [chikoritaWire] }, { party5: [] }, { party6: [chikoritaWire] }, { party6: Array(7).fill(party6[0]) }]) {
    expect(parseFriendState({ ...state(null, null), party6, ...bad })).toBeNull();
  }
});

test('Hoenn usa solo party3 y sin motor se distingue de las demás generaciones', () => {
  const s = setup({ gameId: 'emerald', engineId: 'pokemon-gen3' });
  s.mine.position = null;
  s.mine.party = [{ ...chikorita, generation: 3, species: 252, nickname: 'Treecko' }];
  s.frames(10);
  const msg = s.sent[0].msg;
  const party3 = [{ ...chikoritaWire, generation: 3, species: 252, nickname: 'Treecko' }];
  expect(msg).toEqual({ ...state(null, null), party3 });
  const peer = { ...pablo, game: { ...game, engineId: null, versionId: null } };
  s.setPeers([peer]);
  s.receive('p1', msg);
  expect(s.last().friends[0].party).toEqual(party3);
  s.receive('p1', state(null, [cyndaquil]));
  expect(s.last().friends[0].otherGeneration).toBe(true);
  for (const engineId of ['pokemon-gen4', 'pokemon-gen5', 'pokemon-gen6']) {
    const other = setup({ engineId });
    other.setPeers([peer]);
    other.receive('p1', msg);
    expect(other.last().friends[0]).toMatchObject({ otherGeneration: true, party: { reason: expect.stringContaining('chat') } });
  }
  for (const bad of [{ party: [chikoritaWire] }, { party5: [] }, { party6: [] }, { party3: [chikoritaWire] }, { party3: Array(7).fill(party3[0]) }]) {
    expect(parseFriendState({ ...state(null, null), party3, ...bad })).toBeNull();
  }
});

test('en Esmeralda, un equipo vacío va también en party3', () => {
  const s = setup({ gameId: 'emerald', engineId: 'pokemon-gen3' });
  s.mine.position = null;
  s.mine.party = [];
  s.frames(10);
  expect(s.sent[0].msg).toEqual({ ...state(null, null), party3: [] });
});

describe('intercambios (ADR 0082)', () => {
  const game = (over: Partial<Trade> = {}) => {
    const g = { busy: null as string | null };
    const trade: Trade = {
      status: () => ({ rules: 'hgss', format: 'pk4', trainer: { name: 'Lira', id: 1, female: true }, busy: g.busy }),
      party: () => [{ wire: toWire(rawPk4(chikorita)), blocked: null }],
      refuses: () => null,
      prepare: () => true,
      go: () => true,
      cancel() {},
      state: () => 'idle',
      ...over,
    };
    return { g, trade };
  };
  const ready = { v: 1, t: 'ready', source: 'suya', you: 'me', revision: 1, lang: 'es' };
  const status = { rules: 'hgss', format: 'pk4', trainer: { name: 'Eco', id: 2, female: false }, busy: null };
  const room = (talk: FriendInteraction | null = null) => {
    const { g, trade } = game();
    const s = readyRoom(talk, null, trade);
    s.trade({ ...ready, status });
    s.frames(10);
    const route = () => {
      const mine = s.tradeSent.at(-1)!.msg as { source: string };
      return { v: 1, source: 'suya', target: mine.source, owner: 'suya', n: 1 };
    };
    return { ...s, g, route };
  };

  test('el botón pide, la ventana elige y el otro lo recibe', () => {
    const s = room();
    expect(s.last().friends[0]?.trade).toEqual({ reason: null });
    s.ui({ t: 'trade-ask', id: 'p1' });
    const asked = s.tradeSent.find((m) => (m.msg as { t: string }).t === 'ask')!.msg as { owner: string; source: string; target: string; n: number };
    const panel = s.last().trade!;
    expect(panel).toMatchObject({ peer: 'p1', step: 'outgoing' });
    s.trade({ ...asked, t: 'accept', source: asked.target, target: asked.source });
    expect(s.last().trade).toMatchObject({ step: 'choosing', party: [{ mon: { species: 152 }, blocked: null }] });
    s.ui({ t: 'trade-choose', token: panel.token, slot: 0 });
    expect(s.tradeSent.at(-1)?.msg).toMatchObject({ t: 'offer', mon: { format: 'pk4' } });
    expect(s.last().trade).toMatchObject({ chosen: 0 });
    for (const raro of [{ slot: 'x' }, { slot: 1.5 }, {}]) s.ui({ t: 'trade-choose', token: panel.token, ...raro });
    expect(s.last().trade).toMatchObject({ chosen: 0 });
    s.ui({ t: 'trade-close', token: panel.token });
    expect(s.last().trade).toBeUndefined();
  });

  test('con uno abierto no se puede retar, ni al revés', () => {
    const s = room();
    s.ui({ t: 'trade-ask', id: 'p1' });
    s.frames(10);
    expect(s.last().friends[0]?.challenge?.reason).toBe('En un intercambio');
    s.ui({ t: 'trade-close', token: s.last().trade!.token });
    s.frames(10);
    s.ui({ t: 'challenge-open', id: 'p1' });
    s.ui({ t: 'trade-ask', id: 'p1' });
    expect(s.last().trade).toBeUndefined();
    s.ui({ t: 'challenge-send', id: 'p1', options: { wager: 0, exp: false, double: false } });
    s.frames(10);
    expect(s.last().friends[0]?.trade?.reason).toBe('Ocupado con un reto');
  });

  test('si llega una petición con las opciones de un reto abiertas, se cierran', () => {
    const s = room();
    s.ui({ t: 'challenge-open', id: 'p1' });
    s.trade({ ...s.route(), t: 'ask' });
    expect(s.last().dialog).toBeUndefined();
    expect(s.last().trade).toMatchObject({ step: 'incoming', peer: 'p1' });
  });

  test('desde el menú de hablar, espera a que el mapa se suelte', () => {
    const talk = {
      peer: null as string | null,
      listen: () => true,
      cancel() {
        this.peer = null;
      },
    };
    const s = room(talk);
    talk.peer = 'p1';
    s.g.busy = 'Hablando';
    s.frames(10);
    expect(s.last().dialog).toEqual({ peer: 'p1', step: 'menu' });
    s.ui({ t: 'trade-ask', id: 'p1' });
    expect(talk.peer).toBeNull();
    s.frames(5);
    expect(s.last().trade).toBeUndefined();
    s.g.busy = null;
    s.frames(1);
    expect(s.last().trade).toMatchObject({ step: 'outgoing' });
    s.ui({ t: 'trade-close', token: s.last().trade!.token });

    talk.peer = 'p1';
    s.g.busy = 'Hablando';
    s.ui({ t: 'trade-ask', id: 'p1' });
    s.frames(200);
    expect(s.posted.some((m) => (m as unknown as { notice?: string }).notice === 'Hablando')).toBe(true);
    expect(s.last().trade).toBeUndefined();
  });

  test('sin intercambios en el juego, ni botón ni nada por la sala', () => {
    const s = readyRoom();
    expect(s.last().friends[0]).not.toHaveProperty('trade');
    s.ui({ t: 'trade-ask', id: 'p1' });
    expect(s.tradeSent).toEqual([]);
  });
});
