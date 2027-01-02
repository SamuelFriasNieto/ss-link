import {
  CapabilityRegistry,
  EventBus,
  isUnavailable,
  MEMORY,
  MemoryView,
  PortRegistry,
  ROM,
  STATE_LOCK,
  WIDE_VIEW,
  type CoreEvents,
  type Key,
  type SessionContext,
} from '@ss-link/core';
import {
  BATTLE,
  DUO_BATTLE,
  encodePartyPk5,
  EXP_SHARE,
  FRIEND_INTERACTION,
  INSTANT_TEXT,
  LEVEL_CAP,
  MAP_ITEMS,
  OVERWORLD,
  PARTY,
  PARTY_CARE,
  PK5_PARTY_SIZE,
  POKEDEX,
  PLAYER_BATTLE,
  POSITION,
  REPEL,
  STORY,
  TRADE,
  type PartyMon,
  WILD_ENCOUNTERS,
} from '@ss-link/family-pokemon';
import { partyMon } from '@ss-link/family-pokemon/testing';
import { describe, expect, test } from 'vitest';
import { gen5Engine } from './index';
import { codeRom, FOUND, romParts } from './test/fake-code';
import { fakeRom } from './test/fake-rom';
import { FakeMemory } from './test/fake-memory';
import { loadVersions, parseVersions } from './versions';
import { searchData } from './versions/search';

const WHITE = '2e0eb8546fd022af29f132858661d0d538dd4d06';
const BLACK = 'ba75914b99e1558f217ed082fbac9e86f2021a30';
const WHITE_EN = 'bc696a0dfb448c7b3a8a206f0f8214411a039208';
const rom = (sha1: string, gameCode: string) => ({ sha1, header: { title: 'POKEMON', gameCode }, systemId: 'nds' });
const GAMES: [string, string, string, string][] = [
  ['white', 'IRAS', WHITE, 'white-es'],
  ['white', 'IRAO', WHITE_EN, 'white-en'],
  ['black', 'IRBS', BLACK, 'black-es'],
];

describe('identificación (ADR 0008)', () => {
  test.each(GAMES)('%s (%s) por huella, por código y por prefijo', (gameId, code, sha1, versionId) => {
    expect(gen5Engine.identify(rom(sha1, code))).toMatchObject({ engineId: 'pokemon-gen5', gameId, level: 'exact', versionId });
    expect(gen5Engine.identify(rom('0', code))).toMatchObject({ gameId, level: 'code', versionId, label: expect.stringContaining('(no verificada)') });
    expect(gen5Engine.identify(rom('0', `${code.slice(0, 3)}J`))).toMatchObject({ gameId, level: 'prefix', versionId: null });
  });

  test('ni los de la 4.ª generación ni Blanco 2 y Negro 2 son suyos', () => {
    for (const code of ['IPGS', 'CPUS', 'ADAS', 'IRDO', 'IREO']) expect(gen5Engine.identify(rom('0', code)), code).toBeNull();
  });

  test('cada juego se anuncia con su carátula (ADR 0062)', () => {
    expect(gen5Engine.games.map((g) => g.id)).toEqual(['black', 'white']);
    for (const g of gen5Engine.games) expect(g.coverUrl).toMatch(/^https:\/\/.*\.png$/);
  });

  test('una dirección mal escrita en los datos de una versión no pasa', () => {
    const raw = {
      id: 'v',
      label: 'V',
      sha1: 'ABC',
      gameId: 'white',
      gameCode: 'IRAS',
      language: 'es',
      savePointer: '0x02146128',
      gamePointer: '0x02146208',
      battlePointer: '0x021F6358',
      buttonsPointer: '0x0214697C',
      outbreaks: [[317, 83]],
    };
    expect(parseVersions([raw])[0]).toMatchObject({ sha1: 'abc', savePointer: 0x02146128 });
    expect(() => parseVersions([{ ...raw, gamePointer: '' }])).toThrow(/gamePointer/);
    expect(() => parseVersions([{ ...raw, savePointer: '0' }])).toThrow(/savePointer/);
    expect(() => parseVersions([{ ...raw, buttonsPointer: '' }])).toThrow(/buttonsPointer/);
    expect(() => parseVersions([{ ...raw, gameCode: 'IRBS' }])).toThrow(/gameId/);
    expect(() => parseVersions([{ ...raw, outbreaks: [[317]] }])).toThrow(/outbreaks/);
  });
});

const BASE = 0x02000000;
const CONTROL = 0x0221b598;
const BLOCK = 0x0221bb6c;
const GAME = 0x0224f70c;
const tepig = partyMon({ generation: 5, pid: 0x304f962b, species: 498, nickname: 'Tepig', level: 6, hp: 24, maxHp: 24, nature: 2 });

/** La memoria de Blanco y Negro, con lo que se dé: sin `at`, el juego está en la pantalla de título. */
function ram({
  mons = [tepig],
  at,
  dex = {},
}: {
  mons?: PartyMon[];
  at?: { map: number; x: number; height?: number; z: number };
  dex?: { caught?: number[]; seen?: number[]; shinyFemale?: number[]; magic?: number };
} = {}) {
  const raw = new Uint8Array(0x400000);
  const dv = new DataView(raw.buffer);
  const w = (address: number, value: number) => dv.setUint32(address - BASE, value, true);
  for (const { savePointer, gamePointer } of loadVersions()) {
    w(savePointer, CONTROL);
    w(gamePointer, at ? GAME : 0);
  }
  w(CONTROL + 0x98, BLOCK);
  w(BLOCK + 0x18e00, 6);
  w(BLOCK + 0x18e04, mons.length);
  mons.forEach((m, i) => raw.set(encodePartyPk5(m), BLOCK + 0x18e08 - BASE + i * PK5_PARTY_SIZE));
  if (at) [at.map, at.x * 0x10000, (at.height ?? 0) * 0x10000, at.z * 0x10000].forEach((v, i) => w(GAME + 0x1c0 + 4 * i, v));
  const DEX = BLOCK + 0x21600;
  w(DEX, dex.magic ?? 0xbeefcafe);
  const put = (from: number, species: number[] = []) => {
    for (const s of species) raw[from - BASE + ((s - 1) >> 3)] |= 1 << ((s - 1) & 7);
  };
  put(DEX + 0x08, dex.caught);
  put(DEX + 0x5c, dex.seen);
  put(DEX + 0x5c + 3 * 0x54, dex.shinyFemale);
  return raw;
}

function open(raw: Uint8Array | null, identity = rom(WHITE, 'IRAS'), ports = new PortRegistry()) {
  const match = gen5Engine.identify(identity)!;
  const capabilities = new CapabilityRegistry();
  const ctx: SessionContext = {
    locale: 'es',
    rom: identity,
    match,
    capabilities,
    ports,
    events: new EventBus<CoreEvents>(),
    memory: () => raw && new MemoryView({ name: 'main', base: BASE, size: raw.length }, raw),
  };
  gen5Engine.activate(ctx, match);
  const read = <T>(cap: { read(): T } | { unavailable: true; reason: string }) => ('read' in cap ? cap.read() : cap);
  return { party: () => read(capabilities.get(PARTY)), position: () => read(capabilities.get(POSITION)), capabilities };
}

describe.each(GAMES)('%s: lo que lee', (_, code, sha1) => {
  const of = (raw: Uint8Array | null) => open(raw, rom(sha1, code));

  test('el equipo, desde la copia de la partida', () => {
    expect(of(ram()).party()).toEqual({ mons: [tepig], source: 'engine' });
  });

  test('la posición: la casilla de X y Z, sin la altura, en el mundo de Teselia', () => {
    expect(of(ram({ at: { map: 317, x: 787.5, height: 2, z: 725.5 } })).position()).toEqual({ world: 'unova', mapId: 317, x: 787, y: 725 });
  });

  test('la Pokédex: vista es la que lo está de cualquier sexo o color', () => {
    const { capabilities } = of(ram({ dex: { caught: [498], seen: [495, 498], shinyFemale: [649] } }));
    const dex = capabilities.get(POKEDEX);
    if (isUnavailable(dex)) throw new Error(dex.reason);
    expect(dex.caught()).toEqual(new Set([498]));
    expect(dex.seen()).toEqual(new Set([495, 498, 649]));
  });
});

describe('lo que no se sabe no se enseña', () => {
  test('en la pantalla de título no hay posición', () => {
    expect(open(ram()).position()).toMatchObject({ unavailable: true, reason: expect.stringContaining('título') });
  });

  test('una posición imposible, tampoco', () => {
    for (const at of [
      { map: 427, x: 1, z: 1 },
      { map: 317, x: -3, z: 1 },
      { map: 317, x: 1, z: -1 },
    ])
      expect(open(ram({ at })).position(), JSON.stringify(at)).toMatchObject({ unavailable: true });
  });

  test('sin Pokémon todavía, no hay equipo', () => {
    expect(open(ram({ mons: [] })).party()).toMatchObject({ unavailable: true, reason: 'Todavía no hay equipo' });
  });

  test('sin el puntero o sin memoria, nada', () => {
    for (const raw of [new Uint8Array(0x400000), null]) {
      const game = open(raw);
      expect(game.party()).toMatchObject({ unavailable: true });
      expect(game.position()).toMatchObject({ unavailable: true });
    }
  });

  test.each([
    ['otra cosa', { magic: 1 }],
    ['algo capturado sin haberlo visto', { caught: [498] }],
  ])('una Pokédex con %s', (_, dex) => {
    const found = open(ram({ dex })).capabilities.get(POKEDEX);
    expect(isUnavailable(found) ? found : found.caught()).toMatchObject({ unavailable: true });
  });

  test('un Pokémon a medio descifrar se queda como en la lectura anterior', () => {
    const raw = ram();
    const game = open(raw);
    game.party();
    raw[BLOCK + 0x18e08 + 0x20 - BASE] ^= 0xff;
    expect(game.party()).toEqual({ mons: [tepig], source: 'engine' });
  });

  test('en otro idioma y sin la ROM no hay direcciones: el equipo se busca y la posición dice por qué falta', () => {
    const game = open(ram({ at: { map: 1, x: 1, z: 1 } }), rom('0', 'IRAJ'));
    expect(game.party()).toEqual({ mons: [tepig], source: 'scan' });
    expect(game.position()).toMatchObject({ unavailable: true, reason: expect.stringContaining('versión') });
  });

  test('fuera de combate no hay combate, y en otro idioma se dice que no se sabe', () => {
    const battle = (identity?: ReturnType<typeof rom>) => {
      const cap = open(ram(), identity).capabilities.get(BATTLE);
      return isUnavailable(cap) ? cap : cap.read();
    };
    expect(battle()).toEqual({ unavailable: true, reason: 'No hay combate' });
    expect(battle(rom('0', 'IRAJ'))).toMatchObject({ unavailable: true, reason: expect.stringContaining('versión') });
  });

  test('la panorámica y el texto instantáneo cambian el juego: con el emulador delante; la cámara, solo si se sabe dónde está', () => {
    const ports = new PortRegistry();
    ports.set(MEMORY, new FakeMemory().memory);
    ports.set(ROM, fakeRom({}).reader);
    const here = open(ram(), undefined, ports).capabilities;
    for (const key of [WIDE_VIEW, INSTANT_TEXT]) expect(isUnavailable(here.get<unknown>(key)), key.id).toBe(false);
    const other = open(ram(), rom('0', 'IRAJ'), ports).capabilities;
    for (const key of [WIDE_VIEW, INSTANT_TEXT]) expect(isUnavailable(other.get<unknown>(key)), key.id).toBe(false); // lo suyo se busca en la ROM
    const without = open(ram()).capabilities;
    for (const key of [WIDE_VIEW, INSTANT_TEXT]) expect(isUnavailable(without.get<unknown>(key)), key.id).toBe(true);
  });

  test('hablar con un amigo, solo si se conoce el mapa de esa versión', () => {
    expect(isUnavailable(open(ram()).capabilities.get(FRIEND_INTERACTION))).toBe(false);
    expect(open(ram(), rom('0', 'IRAJ')).capabilities.get(FRIEND_INTERACTION)).toMatchObject({ unavailable: true, reason: expect.stringContaining('versión') });
  });

  test('la historia, con el juego en marcha y solo si se conoce la versión', () => {
    const ports = new PortRegistry();
    ports.set(MEMORY, new FakeMemory().memory);
    expect(isUnavailable(open(ram(), undefined, ports).capabilities.get(STORY))).toBe(false);
    expect(open(ram(), rom('0', 'IRAJ'), ports).capabilities.get(STORY)).toMatchObject({ unavailable: true, reason: expect.stringContaining('versión') });
    expect(open(ram()).capabilities.get(STORY)).toMatchObject({ unavailable: true });
  });

  test('el reparto de experiencia y el tope de nivel se ofrecen; sin el código del combate en la ROM, dicen que no se puede', async () => {
    const ports = new PortRegistry();
    ports.set(MEMORY, new FakeMemory().memory);
    ports.set(ROM, fakeRom({}).reader);
    const { capabilities } = open(ram(), rom(WHITE, 'IRAS'), ports);
    await new Promise((resolve) => setTimeout(resolve, 0));
    const [share, cap] = [capabilities.get(EXP_SHARE), capabilities.get(LEVEL_CAP)];
    if (isUnavailable(share) || isUnavailable(cap)) throw new Error('No se ofrecen');
    const reason = 'Esta versión del juego no permite cambiar la experiencia';
    expect(share.share(50)).toMatchObject({ reason });
    expect(cap.apply(0)).toMatchObject({ reason });
  });

  test('los combates entre jugadores, con la ROM y el emulador delante; entre un Blanco y un Negro, y con nadie de otra generación', () => {
    const ports = new PortRegistry();
    ports.set(MEMORY, new FakeMemory().memory);
    ports.set(ROM, fakeRom({}).reader);
    const offered = [rom(WHITE, 'IRAS'), rom('0', 'IRBS')].map((id) => open(ram(), id, ports).capabilities.get(PLAYER_BATTLE));
    for (const player of offered) {
      if (isUnavailable(player)) throw new Error(player.reason);
      expect(player.status()).toMatchObject({ rules: 'bw', format: 'pk5', busy: expect.any(String) });
    }
    expect(open(ram()).capabilities.get(PLAYER_BATTLE)).toMatchObject({ unavailable: true });
  });

  test('los intercambios, entre los dos juegos, y mientras duran no se cargan estados', () => {
    const ports = new PortRegistry();
    ports.set(MEMORY, new FakeMemory().memory);
    ports.set(ROM, fakeRom({}).reader);
    for (const id of [rom(WHITE, 'IRAS'), rom('0', 'IRBS')]) {
      const { capabilities } = open(ram(), id, ports);
      const [trade, lock] = [capabilities.get(TRADE), capabilities.get(STATE_LOCK)];
      if (isUnavailable(trade) || isUnavailable(lock)) throw new Error('No se ofrecen');
      expect(trade.status()).toMatchObject({ rules: 'gen5', format: 'pk5', busy: expect.any(String) });
      expect(lock.locked).toBe(false);
    }
    expect(open(ram()).capabilities.get(TRADE)).toMatchObject({ unavailable: true });
  });
});

describe('una versión sin datos (otro idioma), con su ROM delante', () => {
  const start = async (reader = codeRom(romParts()), raw = ram({ at: { map: 317, x: 787, z: 725 }, dex: { caught: [498], seen: [498] } })) => {
    const game = new FakeMemory();
    game.put(BASE, raw);
    const ports = new PortRegistry();
    ports.set(MEMORY, game.memory);
    ports.set(ROM, reader);
    const opened = open(raw, rom('0', 'IRBJ'), ports);
    const before = { party: opened.party(), position: opened.position() };
    await searchData(reader, 'black').ready;
    await new Promise((resolve) => setTimeout(resolve, 0));
    const get = <T>(key: Key<T>): T => {
      const cap = opened.capabilities.get(key);
      if (isUnavailable(cap)) throw new Error(`${key.id}: ${cap.reason}`);
      return cap;
    };
    return { ...opened, before, get };
  };

  test('lee lo mismo que una con datos', async () => {
    const { party, position, get, before } = await start();
    expect(before.party).toEqual({ mons: [tepig], source: 'scan' }); // mientras se lee la ROM, el equipo se busca
    expect(before.position).toMatchObject({ unavailable: true });
    expect(party()).toEqual({ mons: [tepig], source: 'engine' });
    expect(position()).toEqual({ world: 'unova', mapId: 317, x: 787, y: 725 });
    expect(get(POKEDEX).caught()).toEqual(new Set([498]));
    expect(get(BATTLE).read()).toEqual({ unavailable: true, reason: 'No hay combate' });
    expect(get(OVERWORLD).self()).toBe('away');
  });

  test('si no aparecen, todo lo que depende de ellas dice que no conoce la versión, y el equipo se sigue buscando', async () => {
    const { party, position, get } = await start(codeRom(romParts(FOUND, { without: 'buttons' })));
    expect(party()).toEqual({ mons: [tepig], source: 'scan' });
    const reason = { unavailable: true, reason: expect.stringContaining('versión') };
    expect(position()).toMatchObject(reason);
    expect(get(POKEDEX).seen()).toMatchObject(reason);
    expect(get(BATTLE).read()).toMatchObject(reason);
    expect(get(OVERWORLD).self()).toMatchObject(reason);
    expect(get(MAP_ITEMS).here()).toMatchObject(reason);
    expect(get(WILD_ENCOUNTERS).here()).toMatchObject(reason);
    expect(get(STORY).run()).toMatchObject({ unavailable: true });
    expect(get(REPEL).apply('all')).toMatchObject({ unavailable: true });
    expect(get(PARTY_CARE).blocked()).toBe('unsupported');
    expect(get(LEVEL_CAP).apply(0)).toMatchObject(reason);
    const duo = get(DUO_BATTLE);
    duo.available(); // empieza a leer la ROM
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(duo.available()).toMatchObject({ unavailable: true });
  });
});
