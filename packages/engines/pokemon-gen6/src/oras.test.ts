// Rubí Omega y Zafiro Alfa: lo que su programa tiene en otro sitio o hace de otra manera. Lo que es igual que en X e Y está en las
// pruebas de cada cosa.
import {
  CapabilityRegistry,
  type CoreEvents,
  EventBus,
  isUnavailable,
  MEMORY,
  PortRegistry,
  ROM,
  type RomReader,
  SAVE_CHECK,
  SAVE_REPAIR,
} from '@ss-link/core';
import {
  type Actor,
  crc16,
  DUO_BATTLE,
  EXP_SHARE,
  GAME_TEXT,
  LEARNSETS,
  LEVEL_CAP,
  MAP_ITEMS,
  PARTY,
  PLAYER_BATTLE,
  POKEDEX,
  POSITION,
  REMATCH,
  REPEL,
  SPRITES,
  STORY,
  WILD_ENCOUNTERS,
} from '@ss-link/family-pokemon';
import { rawPk6 } from '@ss-link/family-pokemon/testing';
import { lz11 } from '@ss-link/system-3ds';
import { garcFile } from '@ss-link/system-3ds/testing';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { GameExp } from './exp/exp';
import { gen6Engine } from './index';
import { createOverworld } from './overworld/overworld';
import { flagReader } from './readers';
import { gameRepel } from './repel';
import { deliver, loadBattle, shareOf } from './test/fake-exp';
import { FakeGame, GAME_DATA, ORAS } from './test/fake-game';
import { BLOCK, FakeMap } from './test/fake-map';
import { archive, type Character, fakeRom, icon, list, mapFile, maps } from './test/fake-rom';
import { call, ifGameOras, native, scriptFile, setFlag } from './test/fake-script';
import { texts } from './texts';
import { loadVersions } from './versions';

const [LITTLEROOT, ROUTE101] = [6, 23];
const rom = (sha1: string, gameCode: string) => ({ sha1, header: { title: 'Pokémon', gameCode }, systemId: '3ds' });
const OR = rom(ORAS.sha1, 'ECRA');
const AS = rom('5eb9ee07f3dba39da4da375266d6c5cdbebf048f', 'ECLA');

function open(game: FakeGame | null = new FakeGame(ORAS), file?: RomReader, rom = OR) {
  const match = gen6Engine.identify(rom)!;
  const [capabilities, ports] = [new CapabilityRegistry(), new PortRegistry()];
  if (game) ports.set(MEMORY, game.memory);
  if (file) ports.set(ROM, file);
  gen6Engine.activate({ locale: 'es', rom, match, capabilities, ports, events: new EventBus<CoreEvents>(), memory: () => null }, match);
  /** La capacidad, que tiene que estar. */
  return <T>(key: Parameters<typeof capabilities.get<T>>[0]): T => {
    const found = capabilities.get(key);
    if (isUnavailable(found)) throw new Error(found.reason);
    return found;
  };
}

test('se reconocen por su huella y por su código', () => {
  expect(gen6Engine.identify(OR)).toMatchObject({ gameId: 'omega-ruby', level: 'exact', versionId: 'omega-ruby-eu' });
  expect(gen6Engine.identify(rom('0', 'ECRA'))).toMatchObject({ gameId: 'omega-ruby', level: 'code', versionId: 'omega-ruby-eu' });
  expect(gen6Engine.identify(AS)).toMatchObject({ gameId: 'alpha-sapphire', level: 'exact', versionId: 'alpha-sapphire-eu' });
  expect(gen6Engine.identify(rom('0', 'ECLA'))).toMatchObject({ gameId: 'alpha-sapphire', level: 'code', versionId: 'alpha-sapphire-eu' });
});

test('Zafiro Alfa lo tiene todo en el mismo sitio que Rubí Omega; solo cambia qué juego dice ser', () => {
  const sapphire = loadVersions().find((v) => v.gameId === 'alpha-sapphire')!;
  const { id, label, sha1, gameId, gameCode } = sapphire;
  expect(sapphire).toEqual({ ...ORAS, id, label, sha1, gameId, gameCode, number: 26 });
  expect(ORAS.number).toBe(27);
  const game = new FakeGame(ORAS);
  game.party([rawPk6({ species: 258 })]);
  game.place({ map: ROUTE101, x: 100, y: 149 });
  const get = open(game, undefined, AS);
  expect(get(PARTY).read()).toMatchObject({ mons: [{ species: 258 }] });
  expect(get(POSITION).read()).toEqual({ world: 'hoenn', mapId: ROUTE101, x: 100, y: 149 });
});

test('el nombre de cada versión es el de su juego y su idioma: por él se sabe si un amigo juega a lo mismo', () => {
  for (const v of loadVersions()) expect(v.id.replace(/-[^-]+$/, '')).toBe(v.gameId);
});

describe('lo que se lee de la memoria', () => {
  test('el equipo, la posición en Hoenn y la Pokédex', () => {
    const game = new FakeGame(ORAS);
    game.party([rawPk6({ species: 255 })]);
    game.place({ map: ROUTE101, x: 100, y: 149 });
    const dex = GAME_DATA + 0x1364c;
    game.put(dex, new Uint8Array(0x6a0));
    game.w32(dex, 0x2f120f17);
    game.put(dex + 8, [1]);
    game.put(dex + 0x68, [5]);
    // Aquí no es la lista de los que vienen de otras generaciones.
    game.put(dex + 0x64c, [2]);
    const get = open(game);
    expect(get(PARTY).read()).toMatchObject({ mons: [{ species: 255 }] });
    expect(get(POSITION).read()).toEqual({ world: 'hoenn', mapId: ROUTE101, x: 100, y: 149 });
    expect([get(POKEDEX).caught(), get(POKEDEX).seen()]).toEqual([new Set([1]), new Set([1, 3])]);
  });
});

describe('lo que se lee de la ROM', () => {
  test('los textos, en el idioma de la partida, y el sitio de cada mapa', async () => {
    const messages = archive(190, { 14: list(622, { 1: 'Destructor' }), 90: list(356, { 1: 'Ruta 101' }) });
    const get = open(undefined, fakeRom({ 'a/0/7/7': messages, 'a/0/1/3': maps({ [ROUTE101]: 1 }, 536, {}, 536) }).reader);
    expect((await get(GAME_TEXT).names('move'))![1]).toBe('Destructor');
    expect(await get(GAME_TEXT).place!(ROUTE101)).toBe('Ruta 101');
  });

  test('los movimientos, que van todos en un archivo', async () => {
    const data = new Uint8Array(4 + 3 * 4 + 2 * 0x24);
    const view = new DataView(data.buffer);
    data.set([0x57, 0x44, 2, 0]); // «WD» y cuántos
    [0x10, 0x34, 0x58].forEach((at, i) => view.setUint32(4 + i * 4, at, true));
    data.set([9, 4, 2, 40, 100, 25], 0x34);
    const files = {
      'a/1/9/5': archive(900, { 255: new Uint8Array(0x50) }),
      'a/1/9/1': archive(900, { 255: Uint8Array.of(1, 0, 7, 0, 255, 255, 255, 255) }),
      'a/1/8/9': garcFile([data]),
    };
    expect(await open(undefined, fakeRom(files).reader)(LEARNSETS).of(255, 0)).toMatchObject([{ id: 1, level: 7, type: 'fire', power: 40, pp: 25 }]);
  });

  test.each([
    ['Bulbasaur', 1, 0, false, 1],
    ['un huevo', 1, 0, true, 973],
  ])('el icono de %s', async (_, species, form, egg, n) => {
    const get = open(undefined, fakeRom({ 'a/0/9/1': archive(974, { [n]: icon(n) }) }).reader);
    expect(await get(SPRITES).icon({ species, form, egg })).toMatchObject({ width: 40, height: 30 });
  });
});

describe('los salvajes', () => {
  const slots = (n: number, species: number) => Array.from({ length: n }, () => [species, 3] as const);
  const groups = { grass: { kind: 1, slots: slots(12, 265) }, horde: { kind: 5, slots: slots(15, 263) } };
  const here = async (file: Uint8Array) => {
    const game = new FakeMap(ORAS);
    game.enter({ map: ROUTE101, x: 100, y: 149 });
    game.zone(ROUTE101, lz11(file)!);
    const wild = open(game, fakeRom({ 'a/0/1/3': maps({}, 536, { [ROUTE101]: file }, 536) }).reader)(WILD_ENCOUNTERS);
    return vi.waitFor(() => {
      const found = wild.here();
      if (isUnavailable(found) || !found.groups.length) throw new Error('aún no');
      return found.groups.map(({ method, variant, rate, mons }) => ({ method, variant, rate, mons: mons.map((m) => [m.species, m.chance]) }));
    });
  };

  test('en la hierba normal no salen hordas andando: hace falta Dulce Aroma', async () => {
    expect(await here(mapFile({ ...groups, dexNav: { kind: 1, slots: slots(3, 283) } }, [], { oras: true }))).toEqual([
      { method: 'grass', variant: undefined, rate: undefined, mons: [[265, 100]] },
      { method: 'horde', variant: 'sweet-scent', rate: undefined, mons: [[263, 100]] },
      { method: 'dex-nav', variant: undefined, rate: undefined, mons: [[283, 100]] },
    ]);
  });

  test('con hierba muy alta, sí', async () => {
    const found = await here(mapFile({ ...groups, tallGrass: { kind: 1, slots: slots(12, 43) } }, [], { oras: true }));
    expect(found.map((g) => [g.method, g.variant, g.rate])).toEqual([
      ['grass', undefined, undefined],
      ['tall-grass', undefined, undefined],
      ['horde', undefined, 5],
    ]);
  });

  test('el repelente total no toca la tabla: deja al jugador siempre recién entrado en la hierba', () => {
    const game = new FakeMap(ORAS);
    const file = lz11(mapFile(groups, [], { oras: true }))!;
    game.zone(259, file);
    game.steps = 31;
    const repel = gameRepel({ memory: game.memory, region: 'main', version: ORAS, texts: texts.es }, 'es', fakeRom({}).reader);
    expect(repel.apply('off')).toBe(true);
    expect(game.steps).toBe(31);
    expect(repel.apply('all')).toBe(true);
    expect([game.steps, repel.blocksAll()]).toEqual([0, true]);
    expect(game.bytes(game.wildTable, 9)).toEqual(file.slice(-4 - 0x104, -4 - 0x104 + 9));
    game.put(GAME_DATA + 0x16ad6, [0]);
    repel.apply('weak');
    expect(game.bytes(GAME_DATA + 0x16ad6, 1)[0]).toBe(2);
  });
});

describe('los objetos del mapa', () => {
  const [POTION, MAX_POTION, NUGGET, CLEAR_BELL, TIDAL_BELL, EON_FLUTE, AMPHAROSITE] = [17, 24, 92, 474, 503, 775, 658];
  const HIDDEN = 0x5853ba;
  /** La ficha de un oculto, que aquí lleva el objeto delante. */
  const buried = (game: FakeGame, n: number, item: number, x: number, y: number) =>
    game.put(HIDDEN + n * 14, new Uint8Array(Uint16Array.of(item, n + 1, x, 74, y, ROUTE101, 128).buffer));
  /** El guion común de los destellos: cada rama da una piedra con la marca que esconde el destello y la de haberla cogido. */
  const stones = scriptFile({
    functions: { shine: [native(2769510366), setFlag(1)], all: [call('shine', 656, 1055, 320), call('shine', AMPHAROSITE, 1056, 321)] },
    scripts: { 10250: 'all' },
  });
  function items({
    characters,
    script = {},
    as = OR,
    game = new FakeGame(ORAS),
  }: {
    characters?: Character[];
    script?: Parameters<typeof scriptFile>[0];
    as?: typeof OR;
    game?: FakeGame;
  }) {
    game.place({ map: ROUTE101, x: 100, y: 149 });
    const files = {
      ...Object.fromEntries(Array.from({ length: 536 }, (_, i) => [i, mapFile()])),
      [ROUTE101]: mapFile({}, characters, { script: scriptFile(script) }),
    };
    const ground = scriptFile({ data: [...Array<number>(9).fill(0), POTION, 1, 0, MAX_POTION, 2, 1] });
    const reader = open(game, fakeRom({ 'a/0/1/3': maps({}, 536, files, 536), 'a/0/2/9': archive(85, { 39: ground, 57: stones }) }).reader, as)(MAP_ITEMS);
    const read = () =>
      vi.waitFor(() => {
        const now = reader.here();
        if (isUnavailable(now)) throw new Error(now.reason);
        return now;
      });
    return { read, game };
  }
  const talk = (...steps: NonNullable<Parameters<typeof scriptFile>[0]['functions']>[string][number][]) => ({
    functions: { talk: steps },
    scripts: { 3: 'talk' },
  });
  const who: Character[] = [{ model: 50, script: 3, x: 10, y: 20 }];

  test('los del suelo', async () => {
    const { read, game } = items({ characters: [{ model: 0x2000, flag: 1307, script: 7001, x: 4, y: 5 }] });
    expect(await read()).toEqual([{ kind: 'ball', item: MAX_POTION, count: 2, taken: false, x: 4, y: 5 }]);
    game.flag(1307);
    expect(await read()).toMatchObject([{ taken: true }]);
  });

  test('los ocultos: el objeto va en la lista de la memoria, que es más larga que la de X e Y', async () => {
    const game = new FakeGame(ORAS);
    buried(game, 1, NUGGET, 168, 108);
    buried(game, 170, 28, 274, 192);
    game.flag(1100 + 171);
    expect(await items({ game }).read()).toEqual([
      { kind: 'hidden', item: NUGGET, count: 1, taken: false, x: 168, y: 108 },
      { kind: 'hidden', item: 28, count: 1, taken: true, x: 274, y: 192 },
    ]);
  });

  test('las megapiedras que brillan: cuál es lo dice la marca de su destello, y que se tiene, otra', async () => {
    const { read, game } = items({ characters: [{ model: 0x203d, flag: 1056, script: 10250, x: 15, y: 16 }] });
    // Las que aún no han salido tienen puesta la que las esconde.
    game.flag(1056);
    expect(await read()).toEqual([{ kind: 'ball', item: AMPHAROSITE, count: 1, taken: false, x: 15, y: 16 }]);
    game.flag(321);
    expect(await read()).toMatchObject([{ taken: true }]);
  });

  test('un regalo que cambia con el juego: solo el de este', async () => {
    const script = talk(ifGameOras(26, [call('give', TIDAL_BELL, 1, 1)], [call('give', CLEAR_BELL, 1, 1)]), setFlag(179));
    expect((await items({ characters: who, script }).read()).map((i) => i.item)).toEqual([CLEAR_BELL]);
    expect((await items({ characters: who, script, as: AS }).read()).map((i) => i.item)).toEqual([TIDAL_BELL]);
  });

  test('un objeto que no hay en X e Y, y las marcas de cada día, que aquí empiezan más tarde', async () => {
    expect(await items({ characters: who, script: talk(call('give', EON_FLUTE, 1, 1), setFlag(3000)) }).read()).toMatchObject([
      { kind: 'gift', item: EON_FLUTE, x: 10, y: 20 },
    ]);
    expect(await items({ characters: who, script: talk(call('give', EON_FLUTE, 1, 1), setFlag(3040)) }).read()).toEqual([]);
  });
});

describe('los amigos en el mapa', () => {
  let game: FakeMap;
  let overworld: ReturnType<typeof createOverworld>;
  let friends: Map<string, Actor>;
  let seen: string[];
  const run = (frames: number) => {
    for (let i = 0; i < frames; i++) {
      seen = overworld.show(friends);
      game.tick();
    }
  };
  const put = (change: Partial<Actor>, frames = 8) => {
    friends = new Map([['ana', { ...(overworld.self() as Actor), exact: undefined, x: 101, y: 149, look: 'girl', ...change }]]);
    run(frames);
  };
  beforeEach(() => {
    game = new FakeMap(ORAS);
    game.enter({ map: ROUTE101, x: 100, y: 149 });
    friends = new Map();
    overworld = createOverworld({ memory: game.memory, region: 'main', version: ORAS, texts: texts.es }, () => ({
      block: BLOCK,
      area: (map) => (map === ROUTE101 || map === LITTLEROOT ? 8 : null),
    }));
  });

  test.each([
    ['walk', 29],
    ['run', 30],
  ] as const)('con paso `%s` mueve las piernas: sus animaciones tienen aquí otro número', (pace, action) => {
    put({ pace });
    put({ pace, x: 103 }, 3);
    expect(game.friends[0].action).toBe(action);
    run(40);
    expect(game.friends[0].action).toBe(1);
  });

  test('a ti se te ve como Bruno o como Aura, también con el traje de los concursos', () => {
    expect(overworld.self()).toMatchObject({ world: 'hoenn', mapId: ROUTE101, x: 100, y: 149, area: 8, look: 'boy', pace: 'walk' });
    for (const [model, look] of [
      [171, 'girl'],
      [173, 'girl'],
      [174, 'boy'],
    ] as const) {
      game.look(model);
      expect(overworld.self()).toMatchObject({ look });
    }
  });

  test('aparecen con su modelo, sin entrar en la partida, andan y se van', () => {
    put({});
    expect(seen).toEqual(['ana']);
    expect(game.friends).toMatchObject([{ model: 171, saved: false, drawn: true, position: [101 * 18 + 9, 147, 149 * 18 + 9] }]);
    put({ x: 102, facing: 'right' }, 30);
    expect(game.friends).toMatchObject([{ position: [102 * 18 + 9, 147, 149 * 18 + 9], facing: 3 }]);
    friends = new Map();
    run(8);
    expect([game.friends, seen]).toEqual([[], []]);
  });

  test('al pasar andando a otra zona siguen, y el juego no se cuelga', () => {
    put({});
    game.cross({ map: LITTLEROOT, x: 100, y: 160 });
    put({ x: 101, y: 159 });
    expect(seen).toEqual(['ana']);
  });

  test('se les habla', () => {
    put({ x: 100, y: 150 });
    expect(overworld.talk.listen()).toBe(true);
    game.pad(1);
    run(8);
    expect([overworld.talk.peer, game.currentEvent !== 0]).toEqual(['ana', true]);
    overworld.talk.cancel();
    run(2);
    expect(game.currentEvent).toBe(0);
  });

  test('dónde está cada uno en la pantalla', () => {
    put({});
    expect(overworld.where().friends.get('ana')).toMatchObject({ screen: 0 });
  });
});

describe('la experiencia', () => {
  test('el reparto y el tope, con los líderes de Hoenn y las medallas de su sitio', () => {
    const game = new FakeMap(ORAS);
    const badges = GAME_DATA + 0x3420 + 0x0c;
    game.put(badges, [0]);
    const exp = new GameExp({ memory: game.memory, region: 'main', version: ORAS, texts: texts.es });
    loadBattle(game);
    exp.share(50);
    expect(exp.apply(0)).toEqual({ leader: 'Petra', level: 14, limit: 14 });
    expect(shareOf(game, 300).gains).toBe(150);
    expect(deliver(game, [{ level: 14, gains: 301 }]).gains).toEqual([0]);
    game.put(badges, [0b111]);
    expect(exp.apply(-1)).toEqual({ leader: 'Candela', level: 28, limit: 27 });
    game.put(badges, [0xff]);
    expect(exp.apply(0)).toMatchObject({ leader: 'Máximo', level: 59 });
  });
});

describe('la partida', () => {
  /** Una partida con las sumas de los bloques que se miran. */
  function save(): Uint8Array {
    const bytes = Uint8Array.from({ length: 0x76000 }, (_, i) => (i * 31 + 7) & 0xff);
    const view = new DataView(bytes.buffer);
    const table = 0x75e10;
    bytes.set(
      [...'FEEB'].map((c) => c.charCodeAt(0)),
      table,
    );
    for (const [id, at, size] of [
      [4, 0x1400, 0x150],
      [10, 0x2000, 0x2100],
    ]) {
      view.setUint32(table + 4 + id * 8, size, true);
      view.setUint16(table + 4 + id * 8 + 4, id, true);
      view.setUint16(table + 4 + id * 8 + 6, crc16(bytes.subarray(at, at + size)), true);
    }
    return bytes;
  }

  test('la suya, y no la de X e Y ni una rota', () => {
    const check = open()(SAVE_CHECK);
    expect(check.accepts(save())).toBe(true);
    expect(check.accepts(save().subarray(0, 0x65600))).toBe(false);
    const broken = save();
    broken[0x1405] ^= 1;
    expect(check.accepts(broken)).toBe(false);
  });
});

test('las marcas de la partida se leen de su sitio', () => {
  const game = new FakeGame(ORAS);
  const has = () => flagReader({ memory: game.memory, region: 'main', version: ORAS, texts: texts.es })!;
  expect(has()(1740 + 561)).toBe(false);
  game.flag(1740 + 561);
  expect([has()(1740 + 561), has()(1740 + 560), has()(1740 + 562)]).toEqual([true, false, false]);
});

test('lo que aún es solo de X e Y se dice', () => {
  const match = gen6Engine.identify(OR)!;
  const [capabilities, ports] = [new CapabilityRegistry(), new PortRegistry()];
  ports.set(MEMORY, new FakeGame(ORAS).memory);
  ports.set(ROM, fakeRom().reader);
  gen6Engine.activate({ locale: 'es', rom: OR, match, capabilities, ports, events: new EventBus<CoreEvents>(), memory: () => null }, match);
  // El fallo que repara es de las calles de Luminalia: en Hoenn nadie va sobre raíles.
  expect(isUnavailable(capabilities.get(SAVE_REPAIR))).toBe(true);
  for (const key of [MAP_ITEMS, DUO_BATTLE, PLAYER_BATTLE, REPEL, EXP_SHARE, LEVEL_CAP, REMATCH, STORY])
    expect(capabilities.get<unknown>(key), key.id).not.toHaveProperty('unavailable');
});
