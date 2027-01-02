import {
  CapabilityRegistry,
  type CoreEvents,
  type Emulator,
  EMULATOR,
  EventBus,
  isUnavailable,
  type Locale,
  MEMORY,
  PortRegistry,
  ROM,
  type SessionContext,
  STATE_LOCK,
  WIDE_VIEW,
} from '@ss-link/core';
import {
  type Actor,
  BATTLE,
  type BattleReader,
  EXP_SHARE,
  FRIEND_INTERACTION,
  type FriendInteraction,
  INSTANT_TEXT,
  LEVEL_CAP,
  type Overworld,
  OVERWORLD,
  PARTY,
  PARTY_CARE,
  PLAYER_BATTLE,
  POKEDEX,
  type Pokedex,
  POSITION,
  type Rematch,
  REMATCH,
  REPEL,
  STORY,
  TRADE,
} from '@ss-link/family-pokemon';
import { rawPk6 } from '@ss-link/family-pokemon/testing';
import { cartridge, garcFile } from '@ss-link/system-3ds/testing';
import { describe, expect, test } from 'vitest';
import { EVENTS } from './duo-battle/functions';
import { archives, program } from './game';
import { gen6Engine } from './index';
import { FakeGame, GAME_DATA, ORAS } from './test/fake-game';
import { BLOCK, FakeMap } from './test/fake-map';
import { FakeStory } from './test/fake-story';
import { loadVersions, parseVersions } from './versions';

const Y = '530b51e972e52adccde5b33943897bbeece74a80';
const X = '1b83db12df1dde35922719a59b30bd58c75e1e65';
const rom = (sha1: string, gameCode: string, systemId = '3ds') => ({ sha1, header: { title: 'Pokémon', gameCode }, systemId });
const GAMES: [string, string, string][] = [
  ['y', 'EK2A', Y],
  ['x', 'EKJA', X],
];

describe('identificación (ADR 0008)', () => {
  test.each(GAMES)('%s por huella, por código y por prefijo', (gameId, code, sha1) => {
    expect(gen6Engine.identify(rom(sha1, code))).toMatchObject({ engineId: 'pokemon-gen6', gameId, level: 'exact', versionId: `${gameId}-eu` });
    expect(gen6Engine.identify(rom('0', code))).toMatchObject({
      gameId,
      level: 'code',
      versionId: `${gameId}-eu`,
      label: expect.stringContaining('(no verificada)'),
    });
    expect(gen6Engine.identify(rom('0', `${code.slice(0, 3)}Z`))).toMatchObject({ gameId, level: 'prefix', versionId: null });
  });

  test('ni otro juego de 3DS ni uno de DS con ese código', () => {
    expect(gen6Engine.identify(rom('0', 'BNDA'))).toBeNull(); // Sol
    expect(gen6Engine.identify(rom('0', 'EK2A', 'nds'))).toBeNull();
  });

  test('cada juego se anuncia con su carátula (ADR 0062)', () => {
    expect(gen6Engine.games.map((g) => g.id)).toEqual(['x', 'y', 'omega-ruby', 'alpha-sapphire']);
    for (const g of gen6Engine.games) expect(g.coverUrl).toMatch(/^https:\/\/.*\.png$/);
  });

  test('una dirección mal escrita en los datos de una versión no pasa', () => {
    const { gameId, gameCode } = loadVersions()[0];
    const raw = {
      id: 'v',
      label: 'V',
      sha1: 'ABC',
      number: 24,
      gameId,
      gameCode,
      gamePointer: '0x1',
      modulesPointer: '0x2',
      gameDataClass: '0x3',
      pokemonClass: '0x4',
      characterClass: '0x5',
      loopSite: '0x6',
      loopStep: '0x7',
      hiddenItems: '0x8',
      trashLists: '0x9',
    };
    expect(parseVersions([raw])[0]).toMatchObject({ sha1: 'abc', gamePointer: 1 });
    expect(() => parseVersions([{ ...raw, modulesPointer: '' }])).toThrow(/modulesPointer/);
    expect(() => parseVersions([{ ...raw, gameCode: 'AAAA' }])).toThrow(/gameId/);
  });
});

function open(game: FakeGame | null = new FakeGame(), identity = rom(Y, 'EK2A'), locale: Locale = 'es', file?: Uint8Array) {
  const match = gen6Engine.identify(identity)!;
  const capabilities = new CapabilityRegistry();
  const ports = new PortRegistry();
  if (game) ports.set(MEMORY, game.memory);
  if (file) ports.set(ROM, { read: async (at: number, length: number) => file.slice(at, at + length) });
  const ctx: SessionContext = { locale, rom: identity, match, capabilities, ports, events: new EventBus<CoreEvents>(), memory: () => null };
  const active = gen6Engine.activate(ctx, match);
  const read = <T>(cap: { read(): T } | { unavailable: true; reason: string }) => ('read' in cap ? cap.read() : cap);
  return { party: () => read(capabilities.get(PARTY)), position: () => read(capabilities.get(POSITION)), capabilities, ports, dispose: () => active.dispose() };
}
const absent = (reason: string) => ({ unavailable: true, reason: expect.stringContaining(reason) });
const hps = (party: ReturnType<ReturnType<typeof open>['party']>) => (isUnavailable(party) ? party.reason : party.mons.map((m) => [m.species, m.hp]));

describe('el equipo', () => {
  test.each(GAMES)('%s: se lee en vivo, cada Pokémon desde su sitio y en su orden', (_, code, sha1) => {
    const game = new FakeGame();
    game.party([rawPk6({ species: 653 }), rawPk6({ species: 263, key: 0x12777 })]);
    expect(open(game, rom(sha1, code)).party()).toMatchObject({
      source: 'engine',
      mons: [{ generation: 6, species: 653, level: 5, hp: 18, maxHp: 20 }, { species: 263 }],
    });
    expect(game.whole).toBe(0);
  });

  test('al cambiar el orden, el juego pone una marca junto a la cantidad, y se sigue leyendo', () => {
    const game = new FakeGame();
    game.party([rawPk6({ species: 263, key: 0x12777 }), rawPk6({ species: 653 })]);
    game.count(0x102);
    expect(hps(open(game).party())).toEqual([
      [263, 18],
      [653, 18],
    ]);
  });

  test('sin Pokémon todavía, o con la partida sin cargar, no hay equipo', () => {
    const game = new FakeGame();
    game.count(0);
    expect(open(game).party()).toEqual(absent('Todavía no hay equipo'));
    game.reset();
    expect(open(game).party()).toEqual(absent('título'));
  });

  test('un Pokémon a medio descifrar se queda como en la lectura anterior; uno nuevo así no se enseña', () => {
    const game = new FakeGame();
    const [first, second] = [rawPk6({ species: 653 }), rawPk6({ species: 263, key: 0x12777 })];
    game.party([first, second]);
    const session = open(game);
    session.party();
    const half = second.slice();
    half[40] ^= 0xff;
    game.party([first, half]);
    for (let i = 0; i < 2; i++)
      expect(hps(session.party())).toEqual([
        [653, 18],
        [263, 18],
      ]);
    expect(hps(open(game).party())).toEqual([[653, 18]]);
  });

  test('un huevo malo no se queda con los datos de antes', () => {
    const game = new FakeGame();
    const session = open(game);
    session.party();
    const bad = rawPk6();
    bad[4] = 1;
    bad[40] ^= 0xff;
    game.party([bad]);
    expect(session.party()).toEqual(absent('Todavía no hay equipo'));
  });

  test('con otro programa (la actualización 1.5) o una cantidad imposible, no se enseña nada', () => {
    const game = new FakeGame();
    game.count(7);
    expect(open(game).party()).toEqual(absent('versión'));
    game.count(1);
    game.otherProgram();
    expect(open(game).party()).toEqual(absent('versión'));
    expect(open(game).position()).toEqual(absent('versión'));
  });
});

describe('la posición', () => {
  test('el mapa y la casilla, en Kalos; la altura no se dice', () => {
    expect(open().position()).toEqual({ world: 'kalos', mapId: 259, x: 459, y: 467 });
  });

  test('entre dos casillas, la que se pisa; el mapa 0 es un pueblo', () => {
    const game = new FakeGame();
    game.place({ map: 0, x: 459.4, y: 466.6 });
    expect(open(game).position()).toMatchObject({ mapId: 0, x: 459, y: 467 });
  });

  test('en un combate y en las pantallas que quitan el mapa, la última; después, la nueva', () => {
    const game = new FakeGame();
    const { position } = open(game);
    const here = position();
    game.modules('DllBattle', 'DllBackGround');
    expect(position()).toEqual(here);
    game.modules('DllField');
    game.blankPlace();
    expect(position()).toEqual(here);
    game.noPlayer();
    expect(position()).toEqual(here);
    game.place({ map: 8, x: 460, y: 555 });
    expect(position()).toMatchObject({ mapId: 8, x: 460, y: 555 });
  });

  test('sin haber visto nunca el mapa, se dice', () => {
    const game = new FakeGame();
    game.modules('DllBattle');
    expect(open(game).position()).toEqual(absent('mapa'));
  });

  test.each(['DllTitle', 'DllStartMenu'])('en %s se olvida la última', (screen) => {
    const game = new FakeGame();
    const { position } = open(game);
    position();
    game.modules(screen);
    expect(position()).toEqual(absent('título'));
    game.modules('DllBattle');
    expect(position()).toEqual(absent('mapa'));
  });

  test('tras reiniciar la consola también', () => {
    const game = new FakeGame();
    const { position } = open(game);
    position();
    game.reset();
    expect(position()).toEqual(absent('título'));
  });

  test('una posición imposible no se enseña', () => {
    for (const x of [-3, 0x1_0000, 1e30, NaN, Infinity]) {
      const game = new FakeGame();
      game.place({ map: 8, x, y: 1 });
      expect(open(game).position(), String(x)).toMatchObject({ unavailable: true });
    }
  });

  test('una lista de piezas que da vueltas no cuelga la app', () => {
    const game = new FakeGame();
    game.modules('DllUno', 'DllDos');
    game.w32(0x006a_7000 + 0x88, 0x006a_5000);
    expect(open(game).position()).toMatchObject({ unavailable: true });
  });
});

describe('los amigos en el mapa', () => {
  const table = new Uint8Array(360 * 56);
  new DataView(table.buffer).setUint16(259 * 56 + 2, 2, true);
  new DataView(table.buffer).setUint16(259 * 56 + 0x20, 0x6c01, true);
  const from = 0x0010_0000;
  const file = cartridge({
    program: { code: { from, pages: 0x43c, size: BLOCK - from }, data: { from: 0x005a_6000, pages: 0x1c, size: 0x1b000 }, zeros: 0x100 },
    files: {
      'a/0/1/2': garcFile([...Array.from({ length: 360 }, () => new Uint8Array(4)), table]),
      [archives.trainers.data]: garcFile(Array.from({ length: 38 }, () => Uint8Array.of(0, 5, 0, 1))),
    },
  });

  test('con la ROM, se ofrecen: lo que hace falta de ella se lee aparte', async () => {
    const { capabilities } = open(new FakeMap(), undefined, 'es', file);
    const overworld = capabilities.get(OVERWORLD) as Overworld;
    expect(overworld.self()).toBe('away');
    await expect.poll(() => overworld.self()).toMatchObject({ world: 'kalos', mapId: 259, area: 2 });
  });

  test('se les habla (ADR 0058), y al cerrar la sesión el jugador no se queda parado', async () => {
    const game = new FakeMap();
    const { capabilities, dispose } = open(game, undefined, 'es', file);
    const [overworld, talk] = [capabilities.get(OVERWORLD) as Overworld, capabilities.get(FRIEND_INTERACTION) as FriendInteraction];
    await expect.poll(() => overworld.self()).toMatchObject({ mapId: 259 });
    const me = overworld.self() as Actor;
    const friends = new Map([['ana', { ...me, y: me.y + 1, exact: undefined }]]);
    const run = (frames: number) => {
      for (let i = 0; i < frames; i++) {
        overworld.show(friends);
        game.tick();
      }
    };
    expect(talk.listen()).toBe(true);
    run(8);
    game.pad(1);
    run(8);
    expect([talk.peer, game.currentEvent !== 0]).toEqual(['ana', true]);
    dispose();
    game.tick();
    expect(game.currentEvent).toBe(0);
  });

  test('se les pide la revancha a los vencidos (ADR 0071), y al cerrar la sesión el jugador no se queda parado', async () => {
    const game = new FakeMap();
    EVENTS.xy.make.forEach(({ value }, i) => game.w32(0x0042_4000 + i * 4, value));
    game.flag(1740 + 37);
    const { capabilities, dispose } = open(game, undefined, 'es', file);
    const rematch = capabilities.get(REMATCH) as Rematch;
    const step = () => {
      const asked = rematch.update(true);
      game.tick();
      return asked;
    };
    game.script(3037, true);
    // Lo que lee de la ROM y la memoria que le da la consola tardan un poco.
    await expect.poll(() => (step(), game.r32(game.currentEvent + program.event.parent))).not.toBe(0);
    game.scriptEnds();
    for (let i = 0; i < 3; i++) step();
    expect([step(), game.currentEvent !== 0]).toEqual([{ trainer: 37, leader: false }, true]);
    dispose();
    game.tick();
    expect(game.currentEvent).toBe(0);
  });

  test('sin ROM no se puede, y se dice', () => {
    for (const key of [OVERWORLD, FRIEND_INTERACTION]) expect(open(new FakeMap()).capabilities.get<unknown>(key), key.id).toEqual(absent('ROM'));
  });
});

describe('la historia (ADR 0030)', () => {
  test('se da en el idioma de la app, y lo guardado es lo que ha escrito el emulador', () => {
    const game = new FakeMap();
    new FakeStory().play(game, GAME_DATA);
    const { capabilities, ports } = open(game, undefined, 'en');
    const story = capabilities.get(STORY);
    if (isUnavailable(story)) throw new Error(story.reason);
    expect(story.saved()).toHaveProperty('unavailable');
    ports.set(EMULATOR, { saveRam: () => new FakeStory().trainer(39).file() } as Partial<Emulator> as Emulator);
    expect(story.saved()).toEqual({ beaten: [], trainers: [39] });
    expect(story.catchUp(['gym-viola'])).toEqual([
      { boss: { key: 'gym-viola', name: 'Viola' }, got: [expect.stringContaining('Bug Badge'), expect.stringContaining('TM83')] },
    ]);
  });
});

describe('los combates entre jugadores (ADR 0058)', () => {
  test('X e Y son el mismo juego, y con uno de DS no se cruzan', () => {
    const player = open(undefined, undefined, 'es', new Uint8Array(0x200)).capabilities.get(PLAYER_BATTLE);
    expect(!isUnavailable(player) && player.status()).toMatchObject({ rules: 'xy', format: 'pk6' });
  });
});

describe('los intercambios (ADR 0082)', () => {
  test('X e Y se cambian entre sí, y mientras tanto no se puede volver a un estado', () => {
    const { capabilities } = open(undefined, undefined, 'es', new Uint8Array(0x200));
    const [trade, lock] = [capabilities.get(TRADE), capabilities.get(STATE_LOCK)];
    if (isUnavailable(trade) || isUnavailable(lock)) throw new Error('No se ofrecen');
    expect(trade.status()).toMatchObject({ rules: 'gen6', format: 'pk6', busy: expect.any(String) });
    expect(lock.locked).toBe(false);
  });

  test('sin la ROM no se puede, y se dice', () => {
    expect(open().capabilities.get(TRADE)).toEqual(absent('ROM'));
  });
});

describe('lo que no hace falta', () => {
  test('la panorámica no hace falta: ya se ven a lo ancho', () => {
    expect(open().capabilities.get(WIDE_VIEW)).toEqual(absent('ya se ve en panorámica'));
  });

  test('curar, el repelente, el texto instantáneo y la revancha se ofrecen con la ROM; sin ella, se dice', () => {
    for (const key of [PARTY_CARE, PLAYER_BATTLE, REPEL, INSTANT_TEXT, REMATCH]) {
      expect(open(undefined, undefined, 'es', new Uint8Array(0x200)).capabilities.get<unknown>(key), key.id).not.toHaveProperty('unavailable');
      expect(open().capabilities.get<unknown>(key), key.id).toEqual(absent('ROM'));
    }
  });

  test('el reparto y el tope no necesitan la ROM', () => {
    for (const key of [EXP_SHARE, LEVEL_CAP]) expect(open().capabilities.get<unknown>(key), key.id).not.toHaveProperty('unavailable');
  });

  test('sin memoria o con una versión desconocida, tampoco equipo ni posición', () => {
    for (const session of [open(null), open(undefined, rom('0', 'EK2Z'))]) {
      expect(session.party()).toMatchObject({ unavailable: true });
      expect(session.position()).toMatchObject({ unavailable: true });
    }
  });

  test('al cerrar la sesión no deja nada puesto', () => {
    const session = open();
    session.dispose();
    expect(session.party()).toMatchObject({ unavailable: true });
  });
});

describe('Pokédex', () => {
  const at = 0x08c7a8d0;
  test.each(GAMES)('%s reúne las cuatro marcas de visto y los obtenidos en otras generaciones', (_, code, sha1) => {
    const game = new FakeGame();
    const dex = open(game, rom(sha1, code)).capabilities.get(POKEDEX) as Pokedex;
    game.put(at, new Uint8Array(0x6a0));
    expect(dex.seen()).toEqual(absent('versión'));
    game.w32(at, 0x2f120f17);
    game.put(at + 8, [1]);
    expect(dex.caught()).toEqual(absent('versión'));
    game.put(at + 0x68, [1]);
    game.put(at + 0xc8, [2]);
    game.put(at + 0x128, [4]);
    game.put(at + 0x188 + 90, [1]);
    game.put(at + 0x64c, [2]);
    expect(dex.caught()).toEqual(new Set([1, 2]));
    expect(dex.seen()).toEqual(new Set([1, 2, 3, 721]));
    game.put(at + 8 + 90, [1]);
    expect(dex.caught()).toEqual(new Set([1, 2, 721]));
    game.reset();
    expect(dex.seen()).toEqual(absent('título'));
    expect(game.whole).toBe(0);
  });
});

describe('combate en curso', () => {
  const context = 0x081fb210;
  const setup = 0x08803c2c;
  const fighter = (slot: number) => 0x08203000 + slot * 0x300;

  function fight(format: number, count: number, trainer = false, oras = false) {
    const game = oras ? new FakeGame(ORAS) : new FakeGame();
    game.modules('DllBattle');
    game.w32(0x081820f0 + (oras ? 0x473c : 0x472c), context);
    game.w32(context + 0x70, context - 0x18);
    game.w32(context - 8, setup);
    game.put(setup, [Number(trainer), format]);
    if (trainer) {
      game.w32(setup + 0x70, setup + 0x200);
      game.w32(setup + 0x228, setup + 0x300);
      game.w32(setup + 0x304, setup + 0x400);
      game.put(setup + 0x400, [77, 0, 97, 0, 114, 0, 99, 0, 0, 0]);
    }
    game.w32(context + 0x8c, 1);
    game.w32(context + 0xa8, count);
    for (let i = 0; i <= count; i++) {
      const row = fighter(i);
      game.w32(context + (i ? 0x90 + 4 * (i - 1) : 0x74), row);
      game.w32(context + (i ? 0x124 + 4 * (i - 1) : 0xf4), row);
      game.w32(row, 0x08ce1ca8);
      game.w32(row + 12, 653 + (20 << 16));
      game.w32(row + 16, 15);
      game.put(row + 24, [5, i ? 11 + i : 0]);
      game.put(row + 0xf6, [10, 0, 9, 0, 12, 0, 10, 0, 13, 0]);
      game.put(row + 0x116, [10, 0, 27]);
      game.put(row + 0x14e, [66]);
    }
    const reader = open(game, oras ? rom(ORAS.sha1, 'ECRA') : undefined).capabilities.get(BATTLE) as BattleReader;
    return { game, read: () => reader.read() };
  }

  test.each([
    [0, 1],
    [1, 2],
    [2, 3],
    [3, 3],
    [4, 5],
  ])('formato %i con %i activos', (format, count) => {
    const { game, read } = fight(format, count);
    expect(read()).toMatchObject({ kind: 'wild', foes: [{ trainer: null, active: Array.from({ length: count }, (_, i) => i) }] });
    game.modules('DllField');
    expect(read()).toMatchObject({ unavailable: true });
  });

  test.each([
    [false, false],
    [true, false],
    [false, true],
    [true, true],
  ])('en dobles solo ocupa un puesto quien tiene compañero (propio %s, rival %s)', (ally, partner) => {
    const { game, read } = fight(1, 5, true);
    // Dos Pokémon sanos por entrenador principal y uno por cada compañero.
    game.w32(context + 0x8c, 2);
    game.w32(context + 0x78, fighter(3));
    game.w32(context + 0xf8, fighter(3));
    game.w32(context + 0xa8, 2);
    if (ally) {
      game.w32(context + 0xc4, 1);
      game.w32(context + 0xac, fighter(4));
      game.w32(context + 0x10c, fighter(4));
    }
    if (partner) {
      game.w32(context + 0xe0, 1);
      game.w32(context + 0xc8, fighter(5));
      game.w32(context + 0x13c, fighter(5));
    }
    expect(read()).toMatchObject({
      player: { active: ally ? [0] : [0, 1] },
      foes: partner ? [{ active: [0] }, { active: [0] }] : [{ active: [0, 1] }],
    });
  });

  test('en un combate en pareja, el equipo del jugador es el de su puesto', () => {
    const { game, read } = fight(1, 5, true);
    for (const [group, count, mon] of [
      [0, 1, 0],
      [2, 1, 4],
    ]) {
      game.w32(context + 0x74 + group * 0x1c + 0x18, count);
      game.w32(context + 0x74 + group * 0x1c, fighter(mon));
    }
    game.w32(context + 0x10c, fighter(4));
    game.w32(fighter(4) + 16, 7);
    game.put(setup + 0x48, [1, 2, 2]);
    expect(read()).toMatchObject({ player: { active: [0], mons: [{ hp: 7 }] } });
    game.put(setup + 0x48, [1, 2, 0]);
    expect(read()).toMatchObject({ player: { active: [0], mons: [{ hp: 15 }] } });
  });

  test('en Rubí Omega, lo mismo desde su sitio', () => {
    expect(fight(1, 2, true, true).read()).toMatchObject({ kind: 'trainer', foes: [{ trainer: 'Marc', active: [0, 1] }], player: { mons: [{ hp: 15 }] } });
  });

  test('contra otro jugador no se enseña su equipo', () => {
    const { game, read } = fight(1, 2, true);
    game.put(setup, [3]);
    expect(read()).toEqual({ unavailable: true, reason: 'Esta clase de combate aún no se sabe leer' });
  });

  test('el orden del equipo se conserva al sustituir al derrotado, aunque se repita la especie', () => {
    const { game, read } = fight(0, 2, true);
    expect(read()).toMatchObject({
      kind: 'trainer',
      foes: [{ trainer: 'Marc', active: [0] }],
      player: { active: [0], mons: [{ hp: 15, moves: [{ id: 10, pp: 27 }] }] },
    });
    game.w32(fighter(1) + 16, 0);
    game.w32(context + 0x90, fighter(2));
    game.w32(context + 0x94, fighter(1));
    game.put(fighter(2) + 0x153, [1]);
    game.put(fighter(2) + 0x14e, [91]);
    game.put(fighter(2) + 0xf6, [103]);
    expect(read()).toMatchObject({ foes: [{ active: [1], mons: [{ hp: 0 }, { hp: 15, form: 1, ability: 91, stats: { atk: 103 } }] }] });
    game.w32(context + 0xa8, 7);
    expect(read()).toMatchObject({ unavailable: true });
  });

  test('no acepta un contexto viejo ni un formato desconocido', () => {
    const { game, read } = fight(0, 1);
    game.w32(context + 0x70, 0);
    expect(read()).toMatchObject({ unavailable: true });
    expect(fight(9, 1).read()).toMatchObject({ unavailable: true });
  });
});
