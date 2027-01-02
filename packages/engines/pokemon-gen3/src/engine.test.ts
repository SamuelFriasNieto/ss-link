import { identifyRom, isUnavailable, type Key, type Plugins, WIDE_VIEW } from '@ss-link/core';
import { encodePartyPk3, PARTY, PLAYER_BATTLE, POKEDEX, POSITION } from '@ss-link/family-pokemon';
import { partyMon } from '@ss-link/family-pokemon/testing';
import { gbaSystem } from '@ss-link/system-gba';
import { describe, expect, test } from 'vitest';
import { gen3Engine, identifyGen3 } from './index';
import { BLOCK1, FakeGame, fakeRom, romInfo, sessionOf } from './test/fake-game';
import { ADDRESSES, loadVersions, parseVersions } from './versions';
import emeraldEs from '../versions/emerald-es.json';

const versions = loadVersions();
const [es, en] = versions;
const plugins: Plugins = { systems: [gbaSystem], families: [], engines: [gen3Engine], features: [] };

function capability<T>(game: FakeGame, key: Key<T>): T {
  const cap = sessionOf(game).ctx.capabilities.get(key);
  if (isUnavailable(cap)) throw new Error(cap.reason);
  return cap;
}

describe('reconocer el juego', () => {
  test.each([
    ['BPES', 'emerald-es'],
    ['BPEE', 'emerald-en'],
  ])('%s, por su huella', (code, id) => {
    const version = versions.find((v) => v.gameCode === code)!;
    expect(identifyGen3(romInfo(version), versions)).toMatchObject({ level: 'exact', gameId: 'emerald', versionId: id });
  });

  test('con otra huella y el mismo código, sin verificar; en otro idioma, sin datos', () => {
    expect(identifyGen3(romInfo(en, { sha1: 'otra' }), versions)).toMatchObject({ level: 'code', versionId: 'emerald-en' });
    const german = romInfo(en, { sha1: 'otra', header: { title: '', gameCode: 'BPED' } });
    expect(identifyGen3(german, versions)).toMatchObject({ level: 'prefix', versionId: null });
  });

  test('ni otro juego ni el mismo código en otra consola', () => {
    expect(identifyGen3(romInfo(en, { sha1: 'otra', header: { title: '', gameCode: 'BPRE' } }), versions)).toBeNull();
    expect(identifyGen3(romInfo(en, { systemId: 'nds' }), versions)).toBeNull();
  });

  test.each(versions)('una ROM modificada con el programa de $id se reconoce por el código', async (version) => {
    expect((await identifyRom(fakeRom(version), 'a.gba', plugins))?.match).toMatchObject({ level: 'code', versionId: version.id });
  });

  test.each(ADDRESSES)('un hack con el código de Esmeralda y %s en otro sitio no se toma por Esmeralda', async (moved) => {
    const id = await identifyRom(fakeRom(en, moved), 'a.gba', plugins);
    expect(id).toMatchObject({ match: null, rom: { header: { gameCode: 'BPEE' } } });
  });

  test('una ROM recortada tampoco', async () => {
    const short = { read: async () => new Uint8Array(2) };
    expect(await gen3Engine.confirm!(identifyGen3(romInfo(en, { sha1: 'otra' }), versions)!, short)).toBe(false);
  });

  test('los datos mal escritos fallan al cargar', () => {
    expect(() => parseVersions([{ ...emeraldEs, party: '20244EC' }])).toThrow('emerald-es.party');
    expect(() => parseVersions([{ ...emeraldEs, usedAt: { ...emeraldEs.usedAt, main: '' } }])).toThrow('emerald-es.usedAt.main');
    expect(() => parseVersions([{ ...emeraldEs, gameCode: 'BPRE' }])).toThrow('emerald-es.gameId');
  });
});

describe('el equipo', () => {
  test('junto a Máximo, sin los tres que lleva él', () => {
    const mons = [1, 2, 3, 4, 5, 6].map((pid) => partyMon({ pid, species: 263, nickname: 'UNO', level: 5, hp: 10, maxHp: 10 }));
    const game = new FakeGame().playing(0, 1, 3, 3);
    game.party(mons);
    game.battle({ flags: 0x40_0049, foes: [mons[0]] });
    expect(capability(game, PARTY).read()).toMatchObject({ mons: [{ pid: 1 }, { pid: 2 }, { pid: 3 }] });
  });
  const mudkip = partyMon({ pid: 0x1234_5678, species: 258, nickname: 'MUDKIP', level: 5, hp: 18, maxHp: 20, ability: 67 });
  const ralts = partyMon({ pid: 0x0bad_cafe, species: 280, nickname: 'RALTS', level: 4, hp: 16, maxHp: 16, ability: 28 });

  test('los que dice la cantidad, en su orden', () => {
    const game = new FakeGame().playing(0, 9, 3, 10);
    game.party([mudkip, ralts], 1);
    const party = capability(game, PARTY);
    expect(party.read()).toMatchObject({ source: 'engine', mons: [{ species: 258, level: 5, hp: 18 }] });
    game.party([mudkip, ralts]);
    expect(party.read()).toMatchObject({ mons: [{ species: 258 }, { species: 280 }] });
  });

  test('uno a medio descifrar sigue como estaba', () => {
    const game = new FakeGame().playing(0, 9, 3, 10);
    game.party([mudkip]);
    const party = capability(game, PARTY);
    party.read();
    const half = encodePartyPk3(mudkip);
    half[0x24] ^= 0xff;
    game.party([half]);
    expect(party.read()).toMatchObject({ mons: [{ species: 258, hp: 18 }] });
  });

  test('sin partida, sin Pokémon o con una cantidad imposible, dice por qué', () => {
    const game = new FakeGame().title();
    game.party([mudkip]);
    const party = capability(game, PARTY);
    expect(party.read()).toEqual({ unavailable: true, reason: expect.stringContaining('aún no ha empezado') });
    game.playing(0, 9, 3, 10).party([]);
    expect(party.read()).toEqual({ unavailable: true, reason: 'Todavía no hay equipo' });
    game.party([mudkip], 7);
    expect(party.read()).toEqual({ unavailable: true, reason: expect.stringContaining('No se sabe leer') });
  });
});

describe('la posición', () => {
  test('el mapa lleva el grupo y su número, y la casilla es la del juego', () => {
    expect(capability(new FakeGame().playing(1, 4, 7, 12), POSITION).read()).toEqual({ world: 'emerald', mapId: 0x0104, x: 7, y: 12 });
  });

  test('en el título no hay: el mapa 0.0 de antes de empezar no es verdad, y el de la partida guardada, tampoco', () => {
    const game = new FakeGame().title();
    const position = capability(game, POSITION);
    expect(position.read()).toEqual({ unavailable: true, reason: expect.stringContaining('aún no ha empezado') });
  });

  test('se sigue al bloque cuando cambia de sitio', () => {
    const game = new FakeGame().playing(0, 9, 3, 10);
    const position = capability(game, POSITION);
    position.read();
    game.place(0x0202_5a04, 0, 16, 5, 6);
    game.blocks(0x0202_5a04);
    expect(position.read()).toMatchObject({ mapId: 16, x: 5, y: 6 });
  });

  test('mientras lo cambia, la de antes: donde apunta aún no está la copia', () => {
    const game = new FakeGame().playing(0, 9, 3, 10);
    const position = capability(game, POSITION);
    const before = position.read();
    game.vblank(false);
    game.blocks(0x0202_5a04);
    game.place(0x0202_5a04, 77, 77, 777, 777);
    expect(position.read()).toEqual(before);
    game.place(0x0202_5a04, 0, 9, 3, 10);
    game.vblank(true);
    expect(position.read()).toEqual(before);
  });

  test('si la primera lectura cae ahí, espera; y al volver al título, no se queda con la de antes', () => {
    const game = new FakeGame().playing(0, 9, 3, 10);
    game.vblank(false);
    const position = capability(game, POSITION);
    expect(position.read()).toEqual({ unavailable: true, reason: expect.stringContaining('cargando') });
    game.vblank(true);
    expect(position.read()).toMatchObject({ mapId: 9 });
    game.title();
    expect(position.read()).toMatchObject({ unavailable: true });
    game.playing(0, 16, 1, 1).vblank(false);
    expect(position.read()).toMatchObject({ unavailable: true });
  });

  test('al salir de un mapa por arriba o por la izquierda, un instante fuera de él: vale la de antes', () => {
    const game = new FakeGame().playing(0, 9, 11, 0);
    const position = capability(game, POSITION);
    const before = position.read();
    game.place(BLOCK1, 0, 9, 11, -1);
    expect(position.read()).toEqual(before);
    game.place(BLOCK1, 0, 16, 11, 19);
    expect(position.read()).toMatchObject({ mapId: 16, x: 11, y: 19 });
  });

  test('una casilla imposible o un puntero a otra parte no se enseñan', () => {
    const game = new FakeGame().playing(0, 9, -1, 10);
    const position = capability(game, POSITION);
    expect(position.read()).toMatchObject({ unavailable: true });
    game.blocks(0x0800_0000);
    expect(position.read()).toMatchObject({ unavailable: true });
  });
});

describe('la Pokédex', () => {
  test('va por el número nacional: Treecko es el 252, y Deoxys, el 386', () => {
    const game = new FakeGame().playing(0, 9, 3, 10);
    game.dex([252, 386], [1, 252, 261, 386]);
    const dex = capability(game, POKEDEX);
    expect(dex.caught()).toEqual(new Set([252, 386]));
    expect(dex.seen()).toEqual(new Set([1, 252, 261, 386]));
  });

  test('uno capturado sin haberlo visto es que se está leyendo otra cosa', () => {
    const game = new FakeGame().playing(0, 9, 3, 10);
    game.dex([252], []);
    expect(capability(game, POKEDEX).caught()).toMatchObject({ unavailable: true });
  });

  test('mientras el juego cambia el bloque de sitio, la de antes', () => {
    const game = new FakeGame().playing(0, 9, 3, 10);
    game.dex([252], [252]);
    const dex = capability(game, POKEDEX);
    dex.caught();
    game.vblank(false);
    game.dex([], []);
    expect(dex.caught()).toEqual(new Set([252]));
  });
});

test('sin memoria, y lo que aún no hace, con su motivo', () => {
  expect(sessionOf(null).ctx.capabilities.get(PARTY)).toMatchObject({ unavailable: true, reason: expect.stringContaining('memoria') });
  const { capabilities } = sessionOf(new FakeGame()).ctx;
  for (const key of [PLAYER_BATTLE] as Key<unknown>[])
    expect(capabilities.get(key), key.id).toMatchObject({ unavailable: true, reason: expect.stringContaining('Esmeralda') });
});

test('la panorámica no está, y no porque falte hacerla (ADR 0064)', () => {
  expect(sessionOf(new FakeGame()).ctx.capabilities.get(WIDE_VIEW)).toMatchObject({
    unavailable: true,
    reason: 'La Game Boy Advance no dibuja más ancho que su pantalla',
  });
});

test('en otro idioma sin datos no se lee nada, y lo dice', () => {
  const german = romInfo(es, { sha1: 'otra', header: { title: '', gameCode: 'BPED' } });
  expect(sessionOf(new FakeGame().playing(0, 9, 3, 10), german).ctx.capabilities.get(POSITION)).toMatchObject({
    unavailable: true,
    reason: expect.stringContaining('No se sabe leer'),
  });
});
