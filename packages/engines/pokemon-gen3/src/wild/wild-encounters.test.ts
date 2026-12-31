// Los salvajes, con una ROM y una partida puestas a mano.
import { isUnavailable } from '@ss-link/core';
import { internalSpecies3, WILD_ENCOUNTERS, type WildGroup } from '@ss-link/family-pokemon';
import { partyMon } from '@ss-link/family-pokemon/testing';
import { describe, expect, test } from 'vitest';
import { FakeCartridge } from '../test/fake-cartridge';
import { FakeGame, sessionOf } from '../test/fake-game';

/** El número que le da el juego. */
const n = (national: number) => internalSpecies3(national)!;
const ROUTE_102 = 0x0011;
const ROUTE_110 = 0x0019;
const ROUTE_119 = 0x0022;
const CAVE = 0x186a;
const PYRAMID = 0x1a1a;
const PIKE = 0x1a27;
const [RALTS, SEEDOT, WURMPLE, MAGIKARP, TENTACOOL, GEODUDE, FEEBAS, LATIAS, LATIOS, ZUBAT, MAREEP] = [280, 273, 265, 129, 72, 74, 349, 380, 381, 41, 179];
const WATER = 0x15;
const torchic = (level: number) => partyMon({ pid: 7, species: 255, nickname: 'P', level, hp: 20, maxHp: 20 });

/** La Ruta 119: 447 casillas de agua, de siete en siete, con una de tierra al final de cada fila. */
const river = () => Array.from({ length: 64 * 8 }, (_, i) => (i % 8 === 7 || i >= 63 * 8 + 6 ? 0 : WATER));

function cartridge(): FakeCartridge {
  const rom = new FakeCartridge()
    .map(0, 0x22, 5, 'RUTA 119')
    .wild([
      {
        map: ROUTE_102,
        land: [
          [3, 3, n(WURMPLE)],
          [4, 4, n(WURMPLE)],
          [3, 4, n(RALTS)],
        ],
        water: [[20, 30, MAGIKARP]],
        rods: [
          [5, 10, MAGIKARP],
          [5, 10, TENTACOOL],
          [10, 30, MAGIKARP],
          [10, 30, TENTACOOL],
          [10, 30, TENTACOOL],
          [30, 35, TENTACOOL],
        ],
      },
      { map: ROUTE_110, land: [[12, 13, n(RALTS)]], water: [[5, 35, TENTACOOL]] },
      { map: ROUTE_119, rods: [[5, 10, MAGIKARP]] },
      { map: CAVE, land: [[10, 14, ZUBAT]] },
      { map: CAVE, land: [[5, 13, MAREEP]], rocks: [[5, 9, GEODUDE]] },
    ])
    .outbreaks([{ species: n(SEEDOT), level: 3, map: 17 }, ...[29, 32, 35, 31].map((map) => ({ species: n(SEEDOT), level: 15, map }))])
    .roamerRoutes([
      [25, 26, 0xff],
      [26, 25],
    ])
    .held(n(RALTS), 0, 155)
    .held(TENTACOOL, 139, 139)
    .wild(
      Array.from({ length: 7 }, (_, i) => ({
        map: 1,
        land: [
          [5, 5, i === 6 ? 2 : 1],
          [5, 5, 2],
        ] as const,
      })),
      'pyramidWild',
    )
    .wild(
      Array.from({ length: 4 }, () => ({
        map: 1,
        land: [
          [5, 5, 100],
          [5, 5, 200],
        ] as const,
      })),
      'pikeWild',
    )
    .ground(0, 0x22, 8, river());
  const rounds = (first: number) =>
    Array.from(
      { length: 20 },
      (_, i) =>
        [
          [first + i, 4],
          [50, 6],
        ] as const,
    );
  rom.lists(
    rounds(1).map((list) => list.map(([s, l]) => [s, 50 - l] as const)),
    rom.table('pyramid50', 80),
  );
  rom.lists(rounds(21), rom.table('pyramidOpen', 80));
  const modes = rom.table('pikeMons', 8);
  [0, 1].forEach((mode) =>
    rom.pointer(
      modes + mode * 4,
      rom.lists(
        Array.from(
          { length: 4 },
          (_, i) =>
            [
              [100, 4],
              [200, 4 + i],
            ] as const,
        ),
      ),
    ),
  );
  return rom;
}

function open(game: FakeGame, rom: FakeCartridge | null = cartridge()) {
  const cap = sessionOf(game, undefined, rom?.rom).ctx.capabilities.get(WILD_ENCOUNTERS);
  if (isUnavailable(cap)) throw new Error(cap.reason);
  return cap;
}

/** Lo que sale ahora, cuando ya se ha leído la ROM. */
async function here(game: FakeGame, rom?: FakeCartridge) {
  const cap = open(game, rom);
  cap.here();
  await cap.all!();
  const now = cap.here();
  if (isUnavailable(now)) throw new Error(now.reason);
  expect(now.period).toBeNull();
  return now.groups;
}
const at = (map: number) => new FakeGame().playing(map >> 8, map & 0xff, 3, 10);
const brief = ({ method, variant, mons }: Pick<WildGroup, 'method' | 'variant' | 'mons'>) => [
  [method, variant].filter(Boolean).join('/'),
  ...mons.map((m) => `${m.species}: ${m.min}-${m.max}, ${m.chance}`),
];
const half = (...values: number[]) => new Uint8Array(Uint16Array.from(values).buffer);

describe('las tablas', () => {
  test('cada método con sus especies juntas, y las tres cañas aparte', async () => {
    const groups = await here(at(ROUTE_102));
    expect(groups.filter((g) => !g.variant).map(brief)).toEqual([
      ['grass', `${RALTS}: 3-4, 60`, `${WURMPLE}: 3-4, 40`],
      ['surf', `${MAGIKARP}: 20-30, 100`],
      ['old-rod', `${MAGIKARP}: 5-10, 70`, `${TENTACOOL}: 5-10, 30`],
      ['good-rod', `${MAGIKARP}: 10-30, 60`, `${TENTACOOL}: 10-30, 40`],
      ['super-rod', `${TENTACOOL}: 30-35, 100`],
    ]);
  });

  test('lo que llevan: lo raro, y lo que llevan siempre', async () => {
    const [grass, surf] = await here(at(ROUTE_110));
    expect(grass.mons[0].items).toEqual([{ item: 155, chance: 5 }]);
    expect(surf.mons[0].items).toEqual([{ item: 139, chance: 100 }]);
  });

  test('en un mapa que no está, no sale nada', async () => {
    expect(await here(at(0x0100))).toEqual([]);
  });

  test('mientras se lee, y sin partida o sin ROM, dice por qué', async () => {
    const cap = open(at(ROUTE_102));
    expect(cap.here()).toEqual({ unavailable: true, reason: 'Leyendo los salvajes del mapa' });
    expect(open(new FakeGame().title()).here()).toMatchObject({ reason: expect.stringContaining('no ha empezado') });
    expect(() => open(at(ROUTE_102), null)).toThrow('No se puede leer la ROM');
  });

  test('una ROM sin la tabla no se puede leer', async () => {
    const cap = open(at(ROUTE_102), new FakeCartridge());
    cap.here();
    expect(await cap.all!()).toBeNull();
    expect(cap.here()).toEqual({ unavailable: true, reason: 'No se pueden leer los salvajes de este mapa' });
  });

  test('sin lo que no son las tablas, lo demás vale igual', async () => {
    const rom = new FakeCartridge().wild([{ map: ROUTE_102, land: [[3, 3, n(RALTS)]] }]);
    expect((await here(at(ROUTE_102), rom)).map(brief)).toEqual([['grass', `${RALTS}: 3-3, 100`]]);
  });
});

describe('los brotes masivos', () => {
  test('el que puede haber en el mapa, aparte', async () => {
    const swarm = (await here(at(ROUTE_102))).filter((g) => g.variant);
    expect(swarm.map(brief)).toEqual([['grass/swarm', `${SEEDOT}: 3-3, 50`]]);
    expect(swarm[0]).toMatchObject({ active: false });
    expect(swarm[0].extra).toBeUndefined();
  });

  test('si lo hay, sale en la hierba, con la probabilidad de la partida', async () => {
    const game = at(ROUTE_102);
    game.saved(0x2b90, [...half(n(SEEDOT)), 17, 0, 3]);
    game.saved(0x2ba1, [40]);
    const groups = await here(game);
    expect(brief(groups[0])).toEqual(['grass', `${SEEDOT}: 3-3, 40`, `${RALTS}: 3-4, 36`, `${WURMPLE}: 3-4, 24`]);
    expect(groups.filter((g) => g.variant)).toMatchObject([{ variant: 'swarm', active: true }]);
  });

  test('si esa especie ya salía en la hierba, se suman las dos', async () => {
    const game = at(ROUTE_102);
    game.saved(0x2b90, [...half(n(WURMPLE)), 17, 0, 9]);
    game.saved(0x2ba1, [50]);
    expect(brief((await here(game))[0])).toEqual(['grass', `${WURMPLE}: 3-9, 70`, `${RALTS}: 3-4, 30`]);
  });

  test('el de otro mapa no cambia nada', async () => {
    const game = at(ROUTE_110);
    game.saved(0x2b90, [...half(n(SEEDOT)), 17, 0, 3]);
    expect((await here(game)).filter((g) => g.variant === 'swarm')).toEqual([]);
  });
});

describe('Feebas', () => {
  const spots = (seed: number) => {
    let value = seed;
    const found: number[] = [];
    while (found.length < 6) {
      value = Number((BigInt(value) * 1103515245n + 12345n) & 0xffff_ffffn);
      const spot = (value >>> 16) % 447 || 447;
      if (spot >= 4) found.push(spot);
    }
    return found;
  };

  test('sale con cualquier caña, y dice las casillas de esa partida', async () => {
    const game = at(ROUTE_119);
    game.saved(0x2e6a, half(0xbeef));
    const feebas = (await here(game)).find((g) => g.variant === 'special-tiles')!;
    expect(brief(feebas)).toEqual(['any-rod/special-tiles', `${FEEBAS}: 20-25, 50`]);
    expect(feebas.extra).toBeUndefined();
    const tiles = [...new Set(spots(0xbeef))].map((s) => ({ x: (s - 1) % 7, y: Math.floor((s - 1) / 7) }));
    expect(feebas.tiles).toHaveLength(tiles.length);
    expect(feebas.tiles).toEqual(expect.arrayContaining(tiles));
  });

  test('si el río no es el del juego, no dice las casillas', async () => {
    const rom = cartridge().ground(0, 0x22, 8, [WATER, 0, WATER, 0, 0, 0, 0, 0]);
    const feebas = (await here(at(ROUTE_119), rom)).find((g) => g.variant === 'special-tiles')!;
    expect(feebas.mons).toHaveLength(1);
    expect(feebas.tiles).toBeUndefined();
  });
});

describe('lo que hay que pedir', () => {
  test('dice qué tiene este juego', () => {
    expect(open(at(ROUTE_102)).extras).toEqual(['tiles', 'roaming', 'event', 'battle-facility']);
  });

  const roamer = (game: FakeGame, species: number, active: boolean) => {
    game.saved(0x31dc + 4, [1, 2, 3, 4, ...half(n(species)), 0, 0, 40]);
    game.saved(0x31dc + 0x13, [active ? 1 : 0]);
  };

  test('el errante, donde puede estar: con la hierba y con Surf, y si está ahora', async () => {
    const game = at(ROUTE_110);
    roamer(game, LATIOS, true);
    game.set(game.version.roamerMap, [0, 26]);
    const away = (await here(game)).filter((g) => g.variant === 'roaming');
    expect(away.map(brief)).toEqual([
      ['grass/roaming', `${LATIOS}: 40-40, 100`],
      ['surf/roaming', `${LATIOS}: 40-40, 100`],
    ]);
    expect(away[0]).toMatchObject({ extra: 'roaming', rate: 25, active: false });
    game.set(game.version.roamerMap, [0, 25]);
    expect((await here(game)).find((g) => g.variant === 'roaming')).toMatchObject({ active: true });
  });

  test('antes de que salga puede ser cualquiera de los dos; después de capturarlo, ninguno', async () => {
    const game = at(ROUTE_110);
    expect((await here(game)).filter((g) => g.variant === 'roaming').map(brief)[0]).toEqual(['grass/roaming', `${LATIAS}: 40-40, 50`, `${LATIOS}: 40-40, 50`]);
    roamer(game, LATIAS, false);
    expect((await here(game)).filter((g) => g.variant === 'roaming')).toEqual([]);
  });

  test('la Cueva Cambiante: la tabla de la partida, y las demás como de evento', async () => {
    const game = at(CAVE);
    const groups = await here(game);
    expect(groups.map(brief)).toEqual([
      ['grass', `${ZUBAT}: 10-14, 100`],
      ['grass/event', `${MAREEP}: 5-13, 100`],
      ['rock-smash/event', `${GEODUDE}: 5-9, 100`],
    ]);
    expect(groups.map((g) => g.extra)).toEqual([undefined, 'event', 'event']);
    game.saved(0x1418, half(1));
    expect((await here(game)).map(brief)[0]).toEqual(['grass', `${MAREEP}: 5-13, 100`]);
    game.saved(0x1418, half(40)); // una que no hay es la primera
    expect((await here(game)).map(brief)[0]).toEqual(['grass', `${ZUBAT}: 10-14, 100`]);
  });

  test('la Pirámide: los de esa ronda y ese piso, sin objetos', async () => {
    const game = at(PYRAMID);
    game.saved(0xcb2, half(6), 2);
    game.saved(0xe1a, half(7 * 21), 2); // la segunda ronda, a la segunda vuelta
    const [group, ...others] = await here(game);
    expect(others).toEqual([]);
    expect(brief(group)).toEqual(['grass/battle-facility', '50: 39-49, 100']);
    expect(group.extra).toBe('battle-facility');
    game.saved(0xcb2, half(0), 2);
    expect(brief((await here(game))[0])).toEqual(['grass/battle-facility', '50: 39-49, 80', '2: 41-51, 20']);
  });

  test('en el nivel libre van con el mejor del equipo, que cuenta como de 60 por lo menos', async () => {
    const game = at(PYRAMID);
    game.saved(0xca9, [1], 2);
    game.party([torchic(98), torchic(20)]);
    expect(brief((await here(game))[0])).toEqual(['grass/battle-facility', '50: 87-97, 80', '21: 89-99, 20']);
    game.party([torchic(20)]);
    expect(brief((await here(game))[0])[1]).toBe('50: 49-59, 80');
  });

  test('el Pike: según la racha', async () => {
    const game = at(PIKE);
    expect(brief((await here(game))[0])).toEqual(['grass/battle-facility', '200: 46-46, 80', '100: 46-46, 20']);
    game.saved(0xe04, half(14 * 20 + 1), 2);
    expect(brief((await here(game))[0])[1]).toBe('200: 45-45, 80');
  });

  test('el Pike en el nivel libre: su racha, y nunca por debajo del 60', async () => {
    const game = at(PIKE);
    game.saved(0xca9, [1], 2);
    game.saved(0xe04, half(0, 14 * 60 + 1), 2);
    game.party([torchic(98)]);
    expect(brief((await here(game))[0])).toEqual(['grass/battle-facility', '200: 91-91, 80', '100: 94-94, 20']);
    game.party([torchic(62)]);
    expect(brief((await here(game))[0])[1]).toBe('200: 60-60, 80');
  });
});

describe('todos los mapas', () => {
  test('cada uno una vez, sin lo que depende de la partida', async () => {
    const areas = (await open(at(ROUTE_102)).all!())!;
    expect(areas.map((a) => a.mapId).toSorted((a, b) => a - b)).toEqual([ROUTE_102, ROUTE_110, ROUTE_119, CAVE, PYRAMID, PIKE]);
    const groups = areas.flatMap((a) => a.groups);
    expect(groups.some((g) => 'active' in g || g.tiles)).toBe(false);
    const where = (species: number) => areas.filter((a) => a.groups.some((g) => g.mons.some((m) => m.species === species))).map((a) => a.mapId);
    expect(where(FEEBAS)).toEqual([ROUTE_119]);
    expect(where(LATIOS)).toEqual([ROUTE_110]);
    expect(where(SEEDOT)).toEqual([ROUTE_102]);
    expect(where(MAREEP)).toEqual([CAVE]);
    expect(where(40)).toEqual([PYRAMID]); // la última ronda del nivel libre
    expect(where(200)).toEqual([PIKE]);
  });

  test('se lee una vez', async () => {
    const rom = cartridge();
    const cap = open(at(ROUTE_102), rom);
    await cap.all!();
    const { reads } = rom;
    cap.here();
    await cap.all!();
    expect(rom.reads).toBe(reads);
  });
});
