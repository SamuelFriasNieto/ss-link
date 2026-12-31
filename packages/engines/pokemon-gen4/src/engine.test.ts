import {
  CapabilityRegistry,
  EventBus,
  isUnavailable,
  MEMORY,
  MemoryView,
  PortRegistry,
  ROM,
  type CoreEvents,
  type EngineMatch,
  type RomInfo,
  type SessionContext,
} from '@ss-link/core';
import {
  BATTLE,
  DUO_BATTLE,
  LEVEL_CAP,
  MAP_ITEMS,
  emptyPartyPk4,
  encodePartyPk4,
  encodeText4,
  EXP_SHARE,
  FRIEND_INTERACTION,
  GAME_TEXT,
  INSTANT_TEXT,
  LEARNSETS,
  PLAYER_BATTLE,
  ON_SCREEN,
  OVERWORLD,
  PARTY,
  PARTY_CARE,
  POKEDEX,
  POSITION,
  REPEL,
  SPRITES,
  STORY,
  WILD_ENCOUNTERS,
} from '@ss-link/family-pokemon';
import { partyMon } from '@ss-link/family-pokemon/testing';
import { ARM9_PREFIX, narcFile, ncgrFile, nclrFile, ndsRom, overlayRom, withArm9 } from '@ss-link/system-nds/testing';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { CREATE_CODE_PT } from './test/fake-game';
import { gen4Engine } from './index';
import { identifyGen4 } from './identify';
import { BATTLE_BASE, fakeBattle } from './test/fake-battle';
import { FakeGame } from './test/fake-game';
import { fakeText, TEXT } from './test/fake-text';
import { loadVersions, parseVersions, SAVE_LAYOUT } from './versions';

const SS_ES_SHA1 = 'beaae88bb1dc7d09de5f393a67ef0559bde508c8';
const MAIN = { name: 'main', base: 0x02000000, size: 0x400000 };
const rom = (sha1: string, gameCode: string): RomInfo => ({ sha1, header: { title: 'POKEMON SS', gameCode }, systemId: 'nds' });

test('el catálogo identifica también por prefijo y respeta la huella exacta', () => {
  expect(gen4Engine.games.map((g) => g.id)).toEqual(['soul-silver', 'heart-gold', 'platinum', 'diamond', 'pearl']);
  expect(gen4Engine.identify(rom(SS_ES_SHA1, 'IPKE'))?.gameId).toBe('soul-silver');
  expect(gen4Engine.identify(rom('', 'IPKJ'))?.gameId).toBe('heart-gold');
  expect(gen4Engine.identify(rom('', 'IPGS'))?.gameId).toBe('soul-silver');
});

describe('versiones', () => {
  test('SoulSilver España está en los datos, con las direcciones como números', () => {
    expect(loadVersions()).toContainEqual({
      id: 'soul-silver-es',
      gameId: 'soul-silver',
      label: 'Pokémon Edición Plata SoulSilver (España)',
      sha1: SS_ES_SHA1,
      gameCode: 'IPGS',
      language: 'es',
      saveBlockPointer: 0x021118c0,
      saveBlock: { party: 0xa0, location: 0x1244 },
      battlePointer: 0x021d1150,
    });
  });

  test('SoulSilver Europa (inglés) está en los datos, con los mismos punteros que HeartGold Europa', () => {
    expect(loadVersions()).toContainEqual({
      id: 'soul-silver-en',
      gameId: 'soul-silver',
      label: 'Pokémon SoulSilver (Europa, inglés)',
      sha1: '27a25c23aa1c0ecabe48a30a004b96c9dbc97730',
      gameCode: 'IPGE',
      language: 'en',
      saveBlockPointer: 0x02111880,
      saveBlock: { party: 0xa0, location: 0x1244 },
      battlePointer: 0x021d1110,
    });
  });

  test('HeartGold Europa (inglés) está en los datos, con el puntero al combate', () => {
    expect(loadVersions()).toContainEqual({
      id: 'heart-gold-en',
      gameId: 'heart-gold',
      label: 'Pokémon HeartGold (Europa, inglés)',
      sha1: 'eb47ab4ba0326ae842135f62c7ec68cf85c9785f',
      gameCode: 'IPKE',
      language: 'en',
      saveBlockPointer: 0x02111880,
      saveBlock: { party: 0xa0, location: 0x1244 },
      battlePointer: 0x021d1110,
    });
  });

  test('HeartGold y SoulSilver comparten la forma del bloque de partida', () => {
    for (const v of loadVersions().filter((v) => ['heart-gold', 'soul-silver'].includes(v.gameId))) expect(v.saveBlock, v.id).toEqual(SAVE_LAYOUT);
  });

  test.each([
    ['platinum-es', 'CPUS', '12faf0dbcf0fb558438e464afbfe7c5b5e79e8c6', 0x021bf880],
    ['platinum-en', 'CPUE', '6b1bd310a0f7293b0d6b260cc6684183146270cc', 0x021bf680],
  ])('Platino está en los datos: %s', (id, gameCode, sha1, battlePointer) => {
    expect(loadVersions().find((v) => v.id === id)).toMatchObject({
      gameId: 'platinum',
      gameCode,
      sha1,
      saveBlock: { party: 0xac, location: 0x1294 },
      battlePointer,
    });
  });
});

test('Diamante España está en los datos', () => {
  expect(loadVersions().find((v) => v.id === 'diamond-es')).toMatchObject({
    gameId: 'diamond',
    gameCode: 'ADAS',
    language: 'es',
    sha1: 'ce2595eba1e23eacb37056598319619f81aefc29',
    saveBlockPointer: 0x02107160,
    saveBlock: { party: 0x2a4, location: 0x144c },
    battlePointer: 0x021c4a5c,
  });
});

test('Perla Europa (inglés) está en los datos', () => {
  expect(loadVersions().find((v) => v.id === 'pearl-en')).toMatchObject({
    gameId: 'pearl',
    gameCode: 'APAE',
    language: 'en',
    sha1: 'b5652db288c75417de159d93d297689c885dbbd1',
    saveBlockPointer: 0x02106fc0,
    saveBlock: { party: 0x2a4, location: 0x144c },
    battlePointer: 0x021c48bc,
  });
});

describe('parseVersions', () => {
  const ok = { id: 'v', label: 'V', sha1: 'ABC', gameCode: 'IPGS', language: 'es', saveBlockPointer: '0x021118C0', gameId: 'soul-silver' };

  test('acepta hexadecimal y decimal, y normaliza la huella', () => {
    expect(parseVersions([ok])[0]).toMatchObject({ sha1: 'abc', saveBlockPointer: 0x021118c0, saveBlock: { party: 0xa0, location: 0x1244 } });
    expect(parseVersions([{ ...ok, saveBlockPointer: '160' }])[0].saveBlockPointer).toBe(160);
  });

  test.each(['', ' ', 'abc', '-1', '1.5', '1e3'])('rechaza direcciones mal escritas o vacías: %j', (bad) => {
    expect(() => parseVersions([{ ...ok, saveBlockPointer: bad }])).toThrow(/v\.saveBlockPointer/);
  });

  test('rechaza un puntero al bloque de partida que sea 0 (sin rellenar)', () => {
    expect(() => parseVersions([{ ...ok, saveBlockPointer: '0x0' }])).toThrow(/saveBlockPointer/);
  });

  test('battlePointer es opcional; si está, no puede ser 0 ni estar mal escrito', () => {
    expect(parseVersions([ok])[0].battlePointer).toBeNull();
    expect(parseVersions([{ ...ok, battlePointer: '0x021D1110' }])[0].battlePointer).toBe(0x021d1110);
    expect(() => parseVersions([{ ...ok, battlePointer: '0x0' }])).toThrow(/battlePointer/);
    expect(() => parseVersions([{ ...ok, battlePointer: 'x' }])).toThrow(/battlePointer/);
  });
});

describe('identifyGen4', () => {
  const v = loadVersions();

  test('exacta por la huella', () => {
    expect(identifyGen4(rom(SS_ES_SHA1, 'IPGS'), v)).toMatchObject({
      engineId: 'pokemon-gen4',
      gameId: 'soul-silver',
      level: 'exact',
      versionId: 'soul-silver-es',
    });
  });

  test('HeartGold Europa, exacta por la huella', () => {
    expect(identifyGen4(rom('eb47ab4ba0326ae842135f62c7ec68cf85c9785f', 'IPKE'), v)).toMatchObject({ level: 'exact', versionId: 'heart-gold-en' });
  });

  test('por código completo con otra huella: misma versión, no verificada', () => {
    const m = identifyGen4(rom('otra', 'IPGS'), v);
    expect(m).toMatchObject({ level: 'code', versionId: 'soul-silver-es' });
    expect(m?.label).toMatch(/no verificada/);
  });

  test('por prefijo: SoulSilver o HeartGold de otra región, sin datos', () => {
    expect(identifyGen4(rom('otra', 'IPGF'), v)).toMatchObject({ level: 'prefix', versionId: null });
    expect(identifyGen4(rom('otra', 'IPKJ'), v)).toMatchObject({ level: 'prefix', versionId: null });
  });

  test('otro juego: no es de este motor', () => {
    expect(identifyGen4(rom('otra', 'IRBS'), v)).toBeNull();
  });

  test('Platino, también de otra región', () => {
    expect(identifyGen4(rom('12faf0dbcf0fb558438e464afbfe7c5b5e79e8c6', 'CPUS'), v)).toMatchObject({
      gameId: 'platinum',
      level: 'exact',
      versionId: 'platinum-es',
    });
    expect(identifyGen4(rom('otra', 'CPUE'), v)).toMatchObject({ gameId: 'platinum', level: 'code', versionId: 'platinum-en' });
    expect(identifyGen4(rom('otra', 'CPUJ'), v)).toMatchObject({ gameId: 'platinum', level: 'prefix', versionId: null, label: 'Pokémon Platino (CPUJ)' });
  });
});

describe('Diamante', () => {
  const v = loadVersions();

  test('se reconoce, también de otra región', () => {
    expect(identifyGen4(rom('ce2595eba1e23eacb37056598319619f81aefc29', 'ADAS'), v)).toMatchObject({
      gameId: 'diamond',
      level: 'exact',
      versionId: 'diamond-es',
    });
    expect(identifyGen4(rom('otra', 'ADAE'), v)).toMatchObject({ gameId: 'diamond', level: 'prefix', versionId: null, label: 'Pokémon Diamante (ADAE)' });
  });
});

describe('Perla', () => {
  const v = loadVersions();

  test('se reconoce como otro juego, también de otra región', () => {
    expect(identifyGen4(rom('b5652db288c75417de159d93d297689c885dbbd1', 'APAE'), v)).toMatchObject({ gameId: 'pearl', level: 'exact', versionId: 'pearl-en' });
    expect(identifyGen4(rom('otra', 'APAS'), v)).toMatchObject({ gameId: 'pearl', level: 'prefix', versionId: null, label: 'Pokémon Perla (APAS)' });
  });
});

/** RAM falsa con el bloque de partida en 0x0227C2D8 (como en una sesión real) y el puntero en 0x021118C0. */
function realLikeRam(opts: { mapId?: number; x?: number; y?: number; party?: boolean; pointer?: boolean; pointerValue?: number } = {}): MemoryView {
  const buf = new Uint8Array(MAIN.size);
  const dv = new DataView(buf.buffer);
  const block = 0x0227c2d8;
  const at = (addr: number) => addr - MAIN.base;
  if (opts.pointer !== false) dv.setUint32(at(0x021118c0), opts.pointerValue ?? block, true);
  const loc = at(block + 0x1244);
  dv.setInt32(loc, opts.mapId ?? 60, true);
  dv.setInt32(loc + 4, -1, true);
  dv.setInt32(loc + 8, opts.x ?? 695, true);
  dv.setInt32(loc + 12, opts.y ?? 399, true);
  if (opts.party !== false) {
    const party = at(block + 0xa0);
    dv.setUint32(party, 6, true);
    dv.setUint32(party + 4, 1, true);
    buf.set(encodePartyPk4(partyMon({ pid: 1, species: 152, nickname: 'CHIKORITA', level: 5, hp: 20, maxHp: 20 })), party + 8);
  }
  return new MemoryView(MAIN, buf);
}

/** `writable`: con la memoria del juego como puerto, para que el motor pueda escribir (la historia, ADR 0030). */
function activate(
  match: EngineMatch,
  view: MemoryView | null,
  gameCode = 'IPGS',
  writable = true,
  romFile?: { read(offset: number, length: number): Promise<Uint8Array> },
) {
  const ports = new PortRegistry();
  if (romFile) ports.set(ROM, romFile);
  if (view && writable)
    ports.set(MEMORY, {
      regions: () => [MAIN],
      read: () => view,
      write: (_region, address, bytes) => (view.raw.set(bytes, address - MAIN.base), true),
      writeCode: () => false,
      checkpoint: () => null,
    });
  const ctx: SessionContext = {
    locale: 'es',
    rom: rom(SS_ES_SHA1, gameCode),
    match,
    capabilities: new CapabilityRegistry(),
    ports,
    events: new EventBus<CoreEvents>(),
    memory: () => view,
  };
  gen4Engine.activate(ctx, match);
  return ctx.capabilities;
}

const exact: EngineMatch = { engineId: 'pokemon-gen4', gameId: 'soul-silver', level: 'exact', versionId: 'soul-silver-es', label: 'SS ES' };
const code: EngineMatch = { ...exact, level: 'code' };
const prefix: EngineMatch = { engineId: 'pokemon-gen4', gameId: 'soul-silver', level: 'prefix', versionId: null, label: 'SoulSilver (IPGF)' };

describe('capacidades del motor', () => {
  test('con la versión exacta lee posición y equipo por el puntero al bloque de partida', () => {
    const caps = activate(exact, realLikeRam());
    const pos = caps.get(POSITION);
    const party = caps.get(PARTY);
    expect(!isUnavailable(pos) && pos.read()).toEqual({ world: 'johto', mapId: 60, x: 695, y: 399 });
    expect(!isUnavailable(party) && party.read()).toMatchObject({ source: 'engine', mons: [{ species: 152, level: 5 }] });
  });

  test('sin bloque de partida (pantalla de título) no hay datos, con motivo', () => {
    const caps = activate(exact, realLikeRam({ pointer: false }));
    const pos = caps.get(POSITION);
    expect(!isUnavailable(pos) && pos.read()).toMatchObject({ unavailable: true });
  });

  test('antes de tener Pokémon, el equipo no está disponible con motivo', () => {
    const party = activate(exact, realLikeRam({ party: false })).get(PARTY);
    expect(!isUnavailable(party) && party.read()).toMatchObject({ unavailable: true });
  });

  test.each([
    ['puntero fuera de la RAM', { pointerValue: 0x41414141 }],
    ['mapa 1000', { mapId: 1000 }],
    ['x negativa', { x: -1 }],
    ['y mayor que 65535', { y: 0x10000 }],
  ])('posición no plausible (%s): no se da', (_name, opts) => {
    const pos = activate(code, realLikeRam(opts)).get(POSITION);
    expect(!isUnavailable(pos) && isUnavailable(pos.read())).toBe(true);
  });

  test('en la pantalla de título de una partida nueva (mapa 0) aún no hay posición', () => {
    const pos = activate(exact, realLikeRam({ mapId: 0, x: 0, y: 0 })).get(POSITION);
    expect(!isUnavailable(pos) && pos.read()).toEqual({ unavailable: true, reason: 'La partida aún no ha empezado' });
  });

  test('el mapa 999 sí es plausible', () => {
    const pos = activate(code, realLikeRam({ mapId: 999 })).get(POSITION);
    expect(!isUnavailable(pos) && pos.read()).toEqual({ world: 'johto', mapId: 999, x: 695, y: 399 });
  });

  test('sin memoria del juego, no hay datos (sin lanzar)', () => {
    const caps = activate(exact, null);
    const pos = caps.get(POSITION);
    const party = caps.get(PARTY);
    expect(!isUnavailable(pos) && isUnavailable(pos.read())).toBe(true);
    expect(!isUnavailable(party) && isUnavailable(party.read())).toBe(true);
  });

  test('un Pokémon que el juego tiene a medio descifrar sigue en el equipo', () => {
    const view = realLikeRam();
    const party = activate(exact, view).get(PARTY);
    const before = !isUnavailable(party) && party.read();
    view.raw[0x0227c2d8 + 0xa0 + 8 + 0x20 - 0x02000000] ^= 0xff;
    expect(before).toMatchObject({ mons: [{ species: 152 }] });
    expect(!isUnavailable(party) && party.read()).toEqual(before);
  });

  test('un equipo con basura no se da como equipo', () => {
    const view = realLikeRam();
    view.raw.fill(0x5a, 0x0227c2d8 + 0xa0 + 8 - 0x02000000, 0x0227c2d8 + 0xa0 + 8 + 236 - 0x02000000);
    const party = activate(code, view).get(PARTY);
    expect(!isUnavailable(party) && isUnavailable(party.read())).toBe(true);
  });

  test('una versión no verificada con basura en memoria no da datos falsos', () => {
    const pos = activate(code, realLikeRam({ mapId: 0x41414141, x: 0x7fffffff })).get(POSITION);
    expect(!isUnavailable(pos) && isUnavailable(pos.read())).toBe(true);
  });
});

describe('la historia de la partida (ADR 0030)', () => {
  /** El perfil del entrenador, como lo guarda SoulSilver. */
  function withProfile(view: MemoryView, block = 0x0227c2d8): MemoryView {
    const dv = new DataView(view.raw.buffer);
    const profile = block + 0x74 - MAIN.base;
    [...encodeText4('LIRA'), 0xffff].forEach((c, i) => dv.setUint16(profile + i * 2, c, true));
    dv.setUint32(profile + 16, 0x374cacc9, true);
    dv.setUint8(profile + 28, 8);
    return view;
  }

  test('con la versión exacta, la ofrece y lee de quién es la partida', () => {
    const story = activate(exact, withProfile(realLikeRam())).get(STORY);
    expect(!isUnavailable(story) && story.run()).toEqual({ story: 'hgss', name: 'LIRA', trainerId: 0x374cacc9 });
  });

  test('sin datos de la versión también, encontrando sola la partida', () => {
    const view = realLikeRam({ pointer: false });
    new DataView(view.raw.buffer).setUint32(0x0210f6e0 - MAIN.base, 0x0227c2d8, true);
    const story = activate(prefix, withProfile(view), 'IPGF').get(STORY);
    expect(!isUnavailable(story) && story.run()).toMatchObject({ name: 'LIRA' });
  });

  test('sin memoria donde escribir, no ofrece la partida ni da nada (sin lanzar)', () => {
    const story = activate(exact, withProfile(realLikeRam()), 'IPGS', false).get(STORY);
    if (isUnavailable(story)) throw new Error(story.reason);
    expect(isUnavailable(story.run())).toBe(true);
    expect(story.catchUp(['gym-falkner'])).toEqual([]);
  });
});

describe('curar el equipo (ADR 0063)', () => {
  test('con memoria del juego la ofrece; sin el mapa en marcha, aún no se puede', () => {
    const care = activate(exact, realLikeRam()).get(PARTY_CARE);
    if (isUnavailable(care)) throw new Error(care.reason);
    expect(care.blocked()).toBe('not-on-field');
  });

  test('sin memoria donde escribir, no la ofrece', () => {
    expect(isUnavailable(activate(exact, realLikeRam(), 'IPGS', false).get(PARTY_CARE))).toBe(true);
  });
});

describe('la Pokédex de la partida (ADR 0061)', () => {
  /** Una Pokédex con Chikorita capturado y Pidgey visto, en algún sitio del bloque. */
  function withDex(view: MemoryView, block = 0x0227c2d8): MemoryView {
    const dex = block + 0x12b8 - MAIN.base;
    new DataView(view.raw.buffer).setUint32(dex, 0xbeefcafe, true);
    const put = (from: number, s: number) => (view.raw[dex + from + ((s - 1) >> 3)] |= 1 << ((s - 1) & 7));
    put(0x04, 152);
    put(0x44, 152);
    put(0x44, 16);
    return view;
  }

  const read = (view: MemoryView, match = exact, gameCode = 'IPGS') => {
    const dex = activate(match, view, gameCode).get(POKEDEX);
    if (isUnavailable(dex)) throw new Error(dex.reason);
    const caught = dex.caught();
    const seen = dex.seen();
    return isUnavailable(caught) || isUnavailable(seen) ? null : { caught: [...caught], seen: [...seen].sort((a, b) => a - b) };
  };

  test('con la versión exacta, lo capturado y lo visto', () => {
    expect(read(withDex(realLikeRam()))).toEqual({ caught: [152], seen: [16, 152] });
  });

  test('sin datos de la versión también, encontrando sola la partida', () => {
    const view = realLikeRam({ pointer: false });
    new DataView(view.raw.buffer).setUint32(0x0210f6e0 - MAIN.base, 0x0227c2d8, true);
    expect(read(withDex(view), prefix, 'IPGF')).toEqual({ caught: [152], seen: [16, 152] });
  });

  test('sin bloque de partida, no disponible', () => {
    expect(read(withDex(realLikeRam({ pointer: false })))).toBeNull();
  });
});

describe('Platino (#212, #217)', () => {
  const BLOCK = 0x0227e1a0;
  const at = (addr: number) => addr - MAIN.base;
  const exactPt: EngineMatch = { engineId: 'pokemon-gen4', gameId: 'platinum', level: 'exact', versionId: 'platinum-es', label: 'Platino ES' };
  const prefixPt: EngineMatch = { ...exactPt, level: 'prefix', versionId: null };

  /** El bloque de Platino, con el equipo, la posición y la Pokédex donde los pone su programa. */
  function platinum(pointer: number) {
    const buf = new Uint8Array(MAIN.size);
    const dv = new DataView(buf.buffer);
    dv.setUint32(at(pointer), BLOCK, true);
    [411, -1, 120, 850].forEach((n, i) => dv.setInt32(at(BLOCK + 0x1294) + i * 4, n, true));
    dv.setUint32(at(BLOCK + 0xac), 6, true);
    dv.setUint32(at(BLOCK + 0xac) + 4, 1, true);
    buf.set(encodePartyPk4(partyMon({ pid: 1, species: 387, nickname: 'TURTWIG', level: 6, hp: 21, maxHp: 21 })), at(BLOCK + 0xac) + 8);
    const dex = at(BLOCK + 0x133c);
    dv.setUint32(dex, 0xbeefcafe, true);
    for (const from of [0x04, 0x44]) buf[dex + from + (386 >> 3)] |= 1 << (386 & 7);
    return new MemoryView(MAIN, buf);
  }

  test.each([
    ['con la versión exacta', exactPt, loadVersions().find((v) => v.id === 'platinum-es')?.saveBlockPointer ?? 0x02000100],
    ['de otra región, encontrando sola la partida', prefixPt, 0x021c0600],
  ])('lee el equipo, la posición en Sinnoh y la Pokédex %s', (_name, match, pointer) => {
    const caps = activate(match, platinum(pointer), 'CPUS');
    const [party, position, dex] = [caps.get(PARTY), caps.get(POSITION), caps.get(POKEDEX)];
    if (isUnavailable(party) || isUnavailable(position) || isUnavailable(dex)) throw new Error('faltan capacidades');
    expect(party.read()).toMatchObject({ source: 'engine', mons: [{ species: 387, level: 6 }] });
    expect(position.read()).toEqual({ world: 'sinnoh', mapId: 411, x: 120, y: 850 });
    expect(dex.caught()).toEqual(new Set([387]));
  });

  test('curar el equipo, también (#296), y ofrecerlo no escribe en la memoria', () => {
    const view = platinum(0x021c0600);
    const before = view.raw.slice();
    const caps = activate(prefixPt, view, 'CPUS');
    const care = caps.get(PARTY_CARE);
    if (isUnavailable(care)) throw new Error(care.reason);
    expect(care.blocked()).toBe('not-on-field');
    expect(Buffer.compare(view.raw, before)).toBe(0);
  });

  test('los combates en pareja, sí, con dificultad y ajustes a solas, y con salvajes (#226)', () => {
    const duo = activate(prefixPt, platinum(0x021c0600), 'CPUS').get(DUO_BATTLE);
    if (isUnavailable(duo)) throw new Error(duo.reason);
    expect([duo.phase(), typeof duo.fighterLevel, typeof duo.soloSettings, typeof duo.wildReady]).toEqual(['idle', 'function', 'function', 'function']);
  });

  test('los combates entre jugadores, sí, con reglas propias: solo contra otro Platino (#226)', () => {
    const player = activate(prefixPt, platinum(0x021c0600), 'CPUS', true, { read: async () => new Uint8Array() }).get(PLAYER_BATTLE);
    if (isUnavailable(player)) throw new Error(player.reason);
    expect(player.status()).toMatchObject({ rules: 'pt', format: 'pk4' });
  });

  test('la historia en pareja, sí, con la suya: no la de HeartGold/SoulSilver', () => {
    const view = platinum(0x021c0600);
    onRoute(view, 344);
    const profile = at(BLOCK + 0x7c);
    const dv = new DataView(view.raw.buffer, view.raw.byteOffset);
    [...encodeText4('MAYA'), 0xffff].forEach((c, i) => dv.setUint16(profile + i * 2, c, true));
    dv.setUint32(profile + 16, 1234, true);
    dv.setUint8(profile + 28, 12);
    const story = activate(prefixPt, view, 'CPUS').get(STORY);
    if (isUnavailable(story)) throw new Error(story.reason);
    expect(story.run()).toEqual({ story: 'pt', name: 'MAYA', trainerId: 1234 });
    expect(story.boss('gym-roark')).toEqual({ key: 'gym-roark', name: 'Roco' });
    expect(story.boss('gym-falkner')).toBeNull();
  });

  test('los amigos en el mapa y dónde salen en la pantalla, sí; con el mapa en marcha dice cómo te ven', () => {
    const view = platinum(0x021c0600);
    onRoute(view, 344);
    const caps = activate(prefixPt, view, 'CPUS');
    const [overworld, onScreen] = [caps.get(OVERWORLD), caps.get(ON_SCREEN)];
    if (isUnavailable(overworld)) throw new Error(overworld.reason);
    expect(overworld.self()).toEqual({ world: 'sinnoh', mapId: 344, x: 201, y: 750, outdoors: true, facing: 'down', look: 'boy', pace: 'walk' });
    expect(isUnavailable(onScreen)).toBe(false);
  });

  /** Un mapa en marcha con el protagonista y su tabla de salvajes, y las funciones del juego que lo reconocen. */
  function onRoute(view: MemoryView, map: number, layout = { matrix: 44, objects: 56, running: 104, pages: 0x20024, data: 0x14, enabled: 0x14e }, swarm = 2) {
    const dv = new DataView(view.raw.buffer);
    const [code, pointer, field, location, events] = [0x0203d1fc, 0x021c09dc, 0x0229fc8c, 0x0227f424, 0x022a4000];
    [0x4804, 0x6800, 0x6840, 0x2800, 0xd101, 0x2000, 0x4770, 0x6940, 0x4770, 0x46c0].forEach((op, i) => dv.setUint16(at(code) + i * 2, op, true));
    dv.setUint32(at(code) + 20, pointer, true);
    dv.setUint32(at(pointer), field, true);
    dv.setUint32(at(field) + 28, location, true);
    dv.setUint32(at(location), map, true);
    dv.setUint32(at(location) + 8, 201, true);
    dv.setUint32(at(location) + 12, 750, true);
    const text = (address: number, hex: string) => hex.split(' ').forEach((h, i) => dv.setUint16(at(address) + i * 2, parseInt(h, 16), true));
    text(0x02061a80, CREATE_CODE_PT);
    text(0x02061bcc, 'b538 1c04 f000 ff36 1c05 1c20 f001 f80c 0429 0c09 f7e2 fb2e 1c20 f7ff ffd8 bd38');
    const [matrix, manager, player, task] = [0x022a5000, 0x022a5100, 0x022a5400, 0x022a5600];
    dv.setUint32(at(field) + layout.matrix, matrix, true);
    dv.setUint32(at(field) + layout.objects, manager, true);
    dv.setUint32(at(manager) + 4, 1, true);
    dv.setUint32(at(manager) + 292, player, true);
    for (const [off, n] of [
      [0, 1],
      [8, 255],
      [12, map],
      [40, 1],
      [100, 201],
      [108, 750],
      [164, 255],
      [176, task],
    ])
      dv.setUint32(at(player) + off, n, true);
    dv.setUint32(at(task) + 16, player, true);
    dv.setUint32(at(field) + 20, events, true);
    dv.setUint32(at(field) + layout.running, 1, true);
    const table = at(events) + 0x920;
    dv.setUint32(table, 30, true);
    for (let i = 0; i < 12; i++) {
      view.raw[table + 4 + i * 8] = 4;
      dv.setUint32(table + 8 + i * 8, 396, true);
    }
    for (const [from, count, species] of [
      [0x64, 2, 104],
      [0x6c, 2, 396],
      [0x74, 2, 396],
      [0x7c, 4, 396],
    ])
      for (let i = 0; i < count; i++) dv.setUint32(table + from + i * 4, species, true);
    // El enjambre de hoy: sin decir otra cosa, el de la Ruta 203 en Platino (la tercera de su lista).
    const page = at(BLOCK) + layout.pages + 25 * 16;
    dv.setUint32(page, 25, true);
    dv.setUint32(page + 8, 0x7f24, true);
    dv.setUint32(at(BLOCK) + layout.data + 0x7f24 + 4, swarm, true);
    view.raw[at(BLOCK) + layout.data + 0x7f24 + layout.enabled] = 1;
    return { table, running: (on: boolean) => dv.setUint32(at(field) + layout.running, on ? 1 : 0, true) };
  }

  test.each([
    ['con la versión exacta', exactPt, loadVersions().find((v) => v.id === 'platinum-es')!.saveBlockPointer],
    ['de otra región', prefixPt, 0x021c0600],
  ])('los salvajes del mapa, con el enjambre de hoy, %s', (_name, match, pointer) => {
    const view = platinum(pointer);
    const { running } = onRoute(view, 344);
    const wild = activate(match, view, 'CPUS').get(WILD_ENCOUNTERS);
    if (isUnavailable(wild)) throw new Error(wild.reason);
    expect(wild.here()).toEqual({
      period: null,
      groups: [
        {
          method: 'grass',
          mons: [
            { species: 396, min: 4, max: 4, chance: 60, items: [] },
            { species: 104, min: 4, max: 4, chance: 40, items: [] },
          ],
        },
        { method: 'grass', variant: 'swarm', active: true, mons: [{ species: 104, min: 4, max: 4, chance: 40, items: [] }] },
      ],
    });
    running(false);
    expect(isUnavailable(wild.here())).toBe(true);
  });

  test('con el repelente constante para todos, los salvajes del mapa se siguen viendo', () => {
    const view = platinum(0x021c0600);
    const { table } = onRoute(view, 344);
    const caps = activate(prefixPt, view, 'CPUS');
    const [wild, repel] = [caps.get(WILD_ENCOUNTERS), caps.get(REPEL)];
    if (isUnavailable(wild) || isUnavailable(repel)) throw new Error('no están');
    const before = wild.here();
    expect(repel.apply('all')).toBe(true);
    expect(view.raw[table]).toBe(0);
    expect(wild.here()).toEqual(before);
    repel.apply('off');
    expect(view.raw[table]).toBe(30);
  });

  test('en Diamante, los salvajes con su mapa en marcha y su partida; ofrecer los amigos en el mapa y la historia no escribe nada', () => {
    const buf = new Uint8Array(MAIN.size);
    new DataView(buf.buffer).setUint32(at(0x02107160), BLOCK, true);
    const view = new MemoryView(MAIN, buf);
    // Su lista de enjambres es otra, más larga: el mapa 203 es el 26, y el último es el 27.
    onRoute(view, 203, { matrix: 40, objects: 52, running: 100, pages: 0x20224, data: 0x214, enabled: 0x10f }, 26);
    const match = gen4Engine.identify(rom('ce2595eba1e23eacb37056598319619f81aefc29', 'ADAS'))!;
    const before = view.raw.slice();
    const caps = activate(match, view, 'ADAS');
    const wild = caps.get(WILD_ENCOUNTERS);
    if (isUnavailable(wild)) throw new Error(wild.reason);
    expect(wild.here()).toMatchObject({
      groups: [
        {
          method: 'grass',
          mons: [
            { species: 396, chance: 60 },
            { species: 104, chance: 40 },
          ],
        },
        { method: 'grass', variant: 'swarm', active: true },
      ],
    });
    for (const key of [OVERWORLD, ON_SCREEN, FRIEND_INTERACTION, STORY, DUO_BATTLE, PARTY_CARE])
      expect(isUnavailable(caps.get<unknown>(key)), key.id).toBe(false);
    for (const key of [LEVEL_CAP, EXP_SHARE]) expect(isUnavailable(caps.get<unknown>(key)), key.id).toBe(true);
    const duo = caps.get(DUO_BATTLE);
    expect(!isUnavailable(duo) && typeof duo.wildReady).toBe('function');
    expect(Buffer.compare(view.raw, before)).toBe(0);
    // Los combates entre jugadores, con la ROM: solo contra otro Diamante o Perla (#275).
    const player = activate(match, view, 'ADAS', true, { read: async () => new Uint8Array() }).get(PLAYER_BATTLE);
    expect(!isUnavailable(player) && player.status()).toMatchObject({ rules: 'dp', format: 'pk4' });
    // Los objetos del mapa, también solo con la ROM (ADR 0067).
    expect(isUnavailable(caps.get(MAP_ITEMS))).toBe(true);
    expect(isUnavailable(activate(match, view, 'ADAS', true, { read: async () => new Uint8Array() }).get(MAP_ITEMS))).toBe(false);
  });

  test.each([
    ['con la versión exacta, por su puntero', exactPt, 0x021bf880, 'engine'],
    ['de otra región, buscándolo', prefixPt, 0x021bf900, 'scan'],
  ])('lee el combate %s', (_name, match, battlePointer, source) => {
    const view = platinum(loadVersions().find((v) => v.id === 'platinum-es')!.saveBlockPointer);
    const dv = new DataView(view.raw.buffer);
    const [root, mine, foe] = [0x022c0284, 0x022cad0c, 0x022cb2dc];
    const own = view.bytes(BLOCK + 0xac, 8 + 236)!;
    view.raw.set(own, at(mine));
    dv.setUint32(at(foe), 6, true);
    dv.setUint32(at(foe) + 4, 1, true);
    view.raw.set(encodePartyPk4(partyMon({ pid: 2, species: 396, nickname: 'STARLY', level: 2, hp: 13, maxHp: 13 })), at(foe) + 8);
    dv.setUint32(at(battlePointer), root, true);
    dv.setUint32(at(root + 0x68), mine, true);
    dv.setUint32(at(root + 0x6c), foe, true);
    const battle = activate(match, view, 'CPUS').get(BATTLE);
    expect(!isUnavailable(battle) && battle.read()).toMatchObject({ source, kind: 'wild', foes: [{ mons: [{ species: 396, level: 2 }] }] });
  });
});

describe('versión sin datos (otro idioma o región)', () => {
  const at = (addr: number) => addr - MAIN.base;
  /** El mismo bloque de partida, con el puntero en la dirección de otra versión que no conocemos. */
  const OTHER_POINTER = 0x0210f6e0;
  const LIVE = 0x0227c2d8;

  function otherVersion(opts: Parameters<typeof realLikeRam>[0] = {}) {
    const view = realLikeRam({ ...opts, pointer: false });
    const dv = new DataView(view.raw.buffer);
    dv.setUint32(at(OTHER_POINTER), LIVE, true);
    return { view, dv };
  }

  /** La copia del último guardado que deja el juego: igual que el bloque, con otra posición y sin nadie que la señale. */
  function staleCopy(view: MemoryView, to: number) {
    view.raw.copyWithin(at(to), at(LIVE), at(LIVE) + 0x1300);
    new DataView(view.raw.buffer).setInt32(at(to) + 0x1244 + 8, 1, true);
  }

  const position = (view: MemoryView) => {
    const pos = activate(prefix, view, 'IPGF').get(POSITION);
    if (isUnavailable(pos)) throw new Error(pos.reason);
    return pos;
  };

  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  test('encuentra sola la posición, sin ninguna dirección apuntada a mano', () => {
    expect(position(otherVersion().view).read()).toEqual({ world: 'johto', mapId: 60, x: 695, y: 399 });
  });

  test.each([
    ['antes', 0x02250000],
    ['después', 0x02376000],
  ])('no confunde el bloque con la copia del último guardado, aunque esté %s', (_where, to) => {
    const { view } = otherVersion();
    staleCopy(view, to);
    expect(position(view).read()).toMatchObject({ x: 695 });
  });

  test('si solo hay una copia que nadie señala, no da su posición', () => {
    const { view, dv } = otherVersion();
    dv.setUint32(at(OTHER_POINTER), 0, true);
    expect(isUnavailable(position(view).read())).toBe(true);
  });

  test('sigue al bloque si el juego lo coloca en otro sitio (al reiniciar la consola)', () => {
    const { view, dv } = otherVersion();
    const pos = position(view);
    pos.read();
    const moved = 0x022a0000;
    view.raw.copyWithin(at(moved), at(LIVE), at(LIVE) + 0x1300);
    dv.setInt32(at(moved) + 0x1244 + 8, 700, true);
    dv.setUint32(at(OTHER_POINTER), moved, true);
    expect(pos.read()).toMatchObject({ x: 700 });
  });

  test('si el puntero encontrado deja de señalar una partida, lo busca otra vez', () => {
    const { view, dv } = otherVersion();
    const pos = position(view);
    pos.read();
    dv.setUint32(at(OTHER_POINTER), 0x02300000, true); // ahí no hay ningún equipo
    dv.setUint32(at(OTHER_POINTER) + 0x400, LIVE, true);
    expect(isUnavailable(pos.read())).toBe(true);
    vi.advanceTimersByTime(5000);
    expect(pos.read()).toMatchObject({ x: 695 });
  });

  /** Una partida recién empezada: el equipo está, con sus 6 huecos vacíos. */
  function newGame(view: MemoryView, block = LIVE) {
    const dv = new DataView(view.raw.buffer);
    dv.setUint32(at(block) + 0xa0, 6, true);
    dv.setUint32(at(block) + 0xa4, 0, true);
    for (let i = 0; i < 6; i++) view.raw.set(emptyPartyPk4(), at(block) + 0xa8 + i * 236);
  }

  test('en una partida nueva, da la posición desde el principio, sin ningún Pokémon', () => {
    const { view } = otherVersion({ mapId: 64, x: 6, y: 6 });
    newGame(view);
    expect(position(view).read()).toEqual({ world: 'johto', mapId: 64, x: 6, y: 6 });
    expect(team(view)).toEqual({ unavailable: true, reason: 'Todavía no hay equipo' });
  });

  test('si el juego aún no ha puesto la partida en memoria, la encuentra después', () => {
    const { view } = otherVersion({ party: false });
    const pos = position(view);
    expect(isUnavailable(pos.read())).toBe(true);

    newGame(view);
    expect(isUnavailable(pos.read())).toBe(true); // recorrer toda la memoria cuesta: no se hace en cada lectura
    vi.advanceTimersByTime(5000);
    expect(pos.read()).toMatchObject({ mapId: 60, x: 695, y: 399 });
  });

  test('si los valores no tienen sentido, no da la posición', () => {
    expect(isUnavailable(position(otherVersion({ mapId: 1000 }).view).read())).toBe(true);
  });

  test('de dos punteros al bloque usa el primero, que es el fijo: el otro cambia jugando', () => {
    const { view, dv } = otherVersion();
    const temporary = 0x022a0288;
    dv.setUint32(at(temporary), LIVE, true);
    const pos = position(view);
    pos.read();
    dv.setUint32(at(temporary), 0, true);
    expect(pos.read()).toMatchObject({ x: 695 });
  });

  const partyOf = (view: MemoryView) => {
    const party = activate(prefix, view, 'IPGF').get(PARTY);
    if (isUnavailable(party)) throw new Error(party.reason);
    return party;
  };
  const team = (view: MemoryView) => partyOf(view).read();

  test('el equipo también es el actual, no el del último guardado', () => {
    const { view } = otherVersion();
    staleCopy(view, 0x02250000);
    const old = encodePartyPk4(partyMon({ pid: 1, species: 152, nickname: 'CHIKORITA', level: 3, hp: 9, maxHp: 14 }));
    view.raw.set(old, at(0x02250000) + 0xa0 + 8);
    expect(team(view)).toMatchObject({ source: 'engine', mons: [{ level: 5, hp: 20 }] });
  });

  test('al empezar una partida nueva no enseña el equipo del último guardado, ni aunque sea lo primero que se hace', () => {
    const { view } = otherVersion();
    staleCopy(view, 0x02250000); // la copia sí tiene Pokémon
    newGame(view);
    expect(team(view)).toEqual({ unavailable: true, reason: 'Todavía no hay equipo' });
    expect(position(view).read()).toMatchObject({ x: 695 });
  });

  test('sin equipo ni partida en la memoria, dice el motivo que ayuda y no el genérico', () => {
    expect(team(otherVersion({ party: false }).view)).toMatchObject({ unavailable: true, reason: expect.stringMatching(/pantalla de título/) });
  });

  test('si no se encuentra el bloque, el equipo se busca como en cualquier otro juego de la familia', () => {
    const { view, dv } = otherVersion();
    dv.setUint32(at(OTHER_POINTER), 0, true);
    expect(team(view)).toMatchObject({ source: 'scan', mons: [{ level: 5 }] });
  });
});

describe('BATTLE', () => {
  const HG = 'eb47ab4ba0326ae842135f62c7ec68cf85c9785f';
  const hg: EngineMatch = { engineId: 'pokemon-gen4', gameId: 'heart-gold', level: 'exact', versionId: 'heart-gold-en', label: 'HG EU' };
  const hgByCode: EngineMatch = { ...hg, level: 'code', label: 'HG (no verificada)' };
  const at = (addr: number) => addr - MAIN.base;

  /** HeartGold EU en combate contra un Hoothoot: bloque de partida y estructura del combate como en una sesión real. */
  function hgInBattle(battlePointerAt = 0x021d1110): MemoryView {
    const buf = new Uint8Array(MAIN.size);
    const dv = new DataView(buf.buffer);
    const block = 0x0227c27c;
    const chikorita = partyMon({ pid: 1, species: 152, nickname: 'CHIKORITA', level: 5, hp: 20, maxHp: 20 });
    const party = (addr: number, mon: ReturnType<typeof partyMon>) => {
      dv.setUint32(at(addr), 6, true);
      dv.setUint32(at(addr) + 4, 1, true);
      buf.set(encodePartyPk4(mon), at(addr) + 8);
    };
    dv.setUint32(at(0x02111880), block, true);
    party(block + 0xa0, chikorita);
    dv.setUint32(at(battlePointerAt), 0x022c0284, true);
    dv.setUint32(at(0x022c0284 + 0x68), 0x022cad0c, true);
    dv.setUint32(at(0x022c0284 + 0x6c), 0x022cb2dc, true);
    party(0x022cad0c, chikorita);
    party(0x022cb2dc, partyMon({ pid: 2, species: 163, nickname: 'HOOTHOOT', level: 2, hp: 14, maxHp: 14, ability: 51 }));
    return new MemoryView(MAIN, buf);
  }

  const battleOf = (match: EngineMatch, view: MemoryView) => {
    const ctx: SessionContext = {
      locale: 'es',
      rom: rom(HG, 'IPKE'),
      match,
      capabilities: new CapabilityRegistry(),
      ports: new PortRegistry(),
      events: new EventBus<CoreEvents>(),
      memory: () => view,
    };
    gen4Engine.activate(ctx, match);
    return ctx.capabilities.get(BATTLE);
  };

  test('HeartGold Europa: el salvaje en combate, por el puntero de la versión', () => {
    const battle = battleOf(hg, hgInBattle());
    expect(!isUnavailable(battle) && battle.read()).toMatchObject({ source: 'engine', foes: [{ mons: [{ species: 163, ability: 51 }] }] });
  });

  test('coincidencia solo por código (no verificada) con el puntero vacío: busca la estructura y declara scan', () => {
    const battle = battleOf(hgByCode, hgInBattle(0x021d1150));
    expect(!isUnavailable(battle) && battle.read()).toMatchObject({ source: 'scan', foes: [{ mons: [{ species: 163 }] }] });
  });

  test('coincidencia por código con el puntero bueno: engine', () => {
    const battle = battleOf(hgByCode, hgInBattle());
    expect(!isUnavailable(battle) && battle.read()).toMatchObject({ source: 'engine' });
  });

  test('una región sin datos también ofrece BATTLE, buscando', () => {
    const battle = battleOf({ ...hg, level: 'prefix', versionId: null, label: 'HeartGold (IPKJ)' }, hgInBattle(0x021d1150));
    expect(!isUnavailable(battle) && battle.read()).toMatchObject({ source: 'scan', foes: [{ mons: [{ species: 163 }] }] });
  });
});

describe('el mapa (OVERWORLD, ADR 0028)', () => {
  test.each(['soul-silver-es', null])('lo ofrece con cualquier versión: %s', (versionId) => {
    const game = new FakeGame();
    game.enterMap(33, 654, 408);
    const ports = new PortRegistry();
    ports.set(MEMORY, game.memory);
    const ctx: SessionContext = {
      locale: 'es',
      rom: rom('x', 'IPGX'),
      match: null,
      capabilities: new CapabilityRegistry(),
      ports,
      events: new EventBus<CoreEvents>(),
      memory: (region, part) => game.memory.read(region ?? 'main', part),
    };
    const match: EngineMatch = { engineId: 'pokemon-gen4', gameId: 'soul-silver', level: versionId ? 'exact' : 'prefix', versionId, label: 'x' };
    const active = gen4Engine.activate(ctx, match);
    const interaction = ctx.capabilities.get(FRIEND_INTERACTION);
    expect(isUnavailable(interaction)).toBe(false);
    expect(isUnavailable(ctx.capabilities.get(PLAYER_BATTLE))).toBe(true);
    if (isUnavailable(interaction)) throw new Error(interaction.reason);
    expect(interaction.peer).toBeNull();
    expect(interaction.listen()).toBe(false); // el juego simulado no tiene las huellas
    const overworld = ctx.capabilities.get(OVERWORLD);
    expect(isUnavailable(overworld) ? overworld : overworld.self()).toMatchObject({ mapId: 33, x: 654, y: 408 });
    const onScreen = ctx.capabilities.get(ON_SCREEN);
    expect(isUnavailable(onScreen) ? onScreen : onScreen.where().self).toMatchObject({ screen: 0 });
    expect(isUnavailable(ctx.capabilities.get(WILD_ENCOUNTERS))).toBe(false);
    expect(isUnavailable(ctx.capabilities.get(REPEL))).toBe(false);
    active.dispose();
    expect(isUnavailable(ctx.capabilities.get(WILD_ENCOUNTERS))).toBe(true);
    expect(isUnavailable(ctx.capabilities.get(FRIEND_INTERACTION))).toBe(true);
    expect(isUnavailable(ctx.capabilities.get(OVERWORLD))).toBe(true);
    expect(isUnavailable(ctx.capabilities.get(ON_SCREEN))).toBe(true);
  });

  test('sin memoria no dice dónde sale nadie', () => {
    const ctx: SessionContext = {
      locale: 'es',
      rom: rom('x', 'IPGX'),
      match: null,
      capabilities: new CapabilityRegistry(),
      ports: new PortRegistry(),
      events: new EventBus<CoreEvents>(),
      memory: () => null,
    };
    gen4Engine.activate(ctx, { engineId: 'pokemon-gen4', gameId: 'soul-silver', level: 'prefix', versionId: null, label: 'x' });
    expect(isUnavailable(ctx.capabilities.get(ON_SCREEN))).toBe(true);
    expect(isUnavailable(ctx.capabilities.get(WILD_ENCOUNTERS))).toBe(true);
  });
});

describe('lo que sale de la ROM (SPRITES, ADR 0035, y GAME_TEXT, ADR 0042)', () => {
  const activate = (ports: PortRegistry, versionId: string | null, gameId = 'soul-silver') => {
    const ctx: SessionContext = {
      locale: 'es',
      rom: rom('x', 'IPGX'),
      match: null,
      capabilities: new CapabilityRegistry(),
      ports,
      events: new EventBus<CoreEvents>(),
      memory: () => null,
    };
    const active = gen4Engine.activate(ctx, { engineId: 'pokemon-gen4', gameId, level: versionId ? 'exact' : 'prefix', versionId, label: 'x' });
    return { ctx, active };
  };

  test.each(['soul-silver-es', null])('los ofrece con cualquier versión si se puede leer la ROM: %s', async (versionId) => {
    const ports = new PortRegistry();
    ports.set(ROM, { read: async () => new Uint8Array(0) });
    const { ctx, active } = activate(ports, versionId);
    const sprites = ctx.capabilities.get(SPRITES);
    const look = { species: 152, form: 0, egg: false };
    expect(isUnavailable(sprites) ? sprites : await sprites.icon(look)).toBeNull(); // esa ROM está vacía
    expect(isUnavailable(ctx.capabilities.get(GAME_TEXT))).toBe(false);
    expect(isUnavailable(ctx.capabilities.get(LEARNSETS))).toBe(false);
    active.dispose();
    expect(isUnavailable(ctx.capabilities.get(SPRITES))).toBe(true);
    expect(isUnavailable(ctx.capabilities.get(GAME_TEXT))).toBe(true);
  });

  test('también en Platino, de los paquetes de su ROM', async () => {
    const file = ndsRom({
      'poketool/icongra/pl_poke_icon.narc': narcFile([
        nclrFile(new Array(48).fill(0x1f)),
        ...new Array(7).fill(new Uint8Array(0)),
        ncgrFile(new Uint8Array(1024).fill(0x11)),
      ]),
    });
    const ports = new PortRegistry();
    ports.set(ROM, { read: async (offset, length) => file.slice(offset, offset + length) });
    const { ctx } = activate(ports, null, 'platinum');
    const sprites = ctx.capabilities.get(SPRITES);
    expect(isUnavailable(sprites) ? sprites : await sprites.icon({ species: 1, form: 0, egg: false })).toMatchObject({ width: 32, height: 32 });
    expect(isUnavailable(ctx.capabilities.get(GAME_TEXT))).toBe(false);
  });

  test('donde no se puede leer la ROM, no los ofrece', () => {
    const { ctx } = activate(new PortRegistry(), 'soul-silver-es');
    expect(isUnavailable(ctx.capabilities.get(SPRITES))).toBe(true);
    expect(isUnavailable(ctx.capabilities.get(GAME_TEXT))).toBe(true);
  });
});

describe('la experiencia para el resto del equipo (EXP_SHARE, ADR 0044)', () => {
  const activateAll = (ports: PortRegistry, versionId: string | null, gameId = 'soul-silver') => {
    const ctx: SessionContext = {
      locale: 'es',
      rom: rom('x', 'IPGX'),
      match: null,
      capabilities: new CapabilityRegistry(),
      ports,
      events: new EventBus<CoreEvents>(),
      memory: () => null,
    };
    gen4Engine.activate(ctx, { engineId: 'pokemon-gen4', gameId, level: versionId ? 'exact' : 'prefix', versionId, label: 'x' });
    return ctx.capabilities;
  };
  const activate = (ports: PortRegistry, versionId: string | null, gameId?: string) => activateAll(ports, versionId, gameId).get(EXP_SHARE);

  test.each([
    ['soul-silver', 'soul-silver-es', 12],
    ['soul-silver', null, 12],
    ['platinum', 'platinum-es', 16],
    ['platinum', null, 16],
  ])('cambia el código del combate que hay en la ROM, con cualquier versión: %s, %s', async (gameId, versionId, id) => {
    const game = new FakeGame();
    const file = overlayRom([{ id, base: BATTLE_BASE, file: fakeBattle.bytes }]);
    const ports = new PortRegistry();
    ports.set(MEMORY, game.memory);
    ports.set(ROM, { read: async (offset, length) => file.slice(offset, offset + length) });
    const share = activate(ports, versionId, gameId);
    if (isUnavailable(share)) throw new Error(share.reason);
    await new Promise((r) => setTimeout(r, 0));
    const at = () => game.ram.slice(BATTLE_BASE - MAIN.base, BATTLE_BASE - MAIN.base + fakeBattle.bytes.length);
    expect(share.share(50)).toBe(true);
    game.ram.set(fakeBattle.bytes, BATTLE_BASE - MAIN.base);
    share.share(50);
    game.ram[0x023ffc3c - MAIN.base]++; // otro fotograma
    expect(share.share(50)).toBe(true);
    expect(at()).not.toEqual(fakeBattle.bytes);
  });

  test.each(['soul-silver', 'platinum'])('el tope de nivel (ADR 0056) se ofrece con ella: %s', (gameId) => {
    const ports = new PortRegistry();
    ports.set(MEMORY, new FakeGame().memory);
    ports.set(ROM, { read: async () => new Uint8Array(0) });
    expect(isUnavailable(activateAll(ports, null, gameId).get(LEVEL_CAP))).toBe(false);
  });

  test('donde no se puede leer la ROM o la memoria, no la ofrece', () => {
    const onlyRom = new PortRegistry();
    onlyRom.set(ROM, { read: async () => new Uint8Array(0) });
    const onlyMemory = new PortRegistry();
    onlyMemory.set(MEMORY, new FakeGame().memory);
    for (const ports of [onlyRom, onlyMemory]) expect(isUnavailable(activate(ports, 'soul-silver-es'))).toBe(true);
  });
});

// El panel de amigos saca de ahí si otro jugador juega a lo mismo: el id del juego no va en su anuncio.
test('el id de cada versión es el de su juego y el idioma', () => {
  for (const v of loadVersions()) expect(v.id).toBe(`${v.gameId}-${v.language}`);
});

describe('el texto instantáneo (INSTANT_TEXT, ADR 0068)', () => {
  const activate = (gameId: string, versionId: string | null, file: Uint8Array | null) => {
    const game = new FakeGame();
    const ports = new PortRegistry();
    ports.set(MEMORY, game.memory);
    if (file) ports.set(ROM, { read: async (offset, length) => file.slice(offset, offset + length) });
    const ctx: SessionContext = {
      locale: 'es',
      rom: rom('x', 'IPGX'),
      match: null,
      capabilities: new CapabilityRegistry(),
      ports,
      events: new EventBus<CoreEvents>(),
      memory: () => null,
    };
    gen4Engine.activate(ctx, { engineId: 'pokemon-gen4', gameId, level: versionId ? 'exact' : 'prefix', versionId, label: 'x' });
    return { game, text: ctx.capabilities.get(INSTANT_TEXT) };
  };

  test.each([
    ['soul-silver', 'soul-silver-es', 0],
    ['soul-silver', null, 0],
    ['platinum', null, 0],
    ['diamond', null, 1],
  ] as const)('cambia el código de la ROM, con cualquier versión: %s, %s', async (gameId, versionId, shape) => {
    const { code } = fakeText(shape);
    const { game, text } = activate(gameId, versionId, withArm9(ndsRom({}), code.subarray(ARM9_PREFIX), { load: MAIN.base, params: false }));
    if (isUnavailable(text)) throw new Error(text.reason);
    await new Promise((r) => setTimeout(r, 0));
    game.ram.set(code.subarray(TEXT.at - MAIN.base, TEXT.at - MAIN.base + 64), TEXT.at - MAIN.base);
    const now = () => game.ram.slice(TEXT.at - MAIN.base, TEXT.at - MAIN.base + 64);
    const before = now();
    expect(text.apply(false)).toBe(true);
    expect(now()).toEqual(before);
    expect(text.apply(true)).toBe(true);
    expect(now()).not.toEqual(before);
  });

  test('sin poder leer la ROM no se ofrece', () => {
    expect(isUnavailable(activate('soul-silver', null, null).text)).toBe(true);
  });
});
