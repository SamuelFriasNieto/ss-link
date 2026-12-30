import { isUnavailable } from '@ss-link/core';
import { WILD_ENCOUNTERS, type WildHere } from '@ss-link/family-pokemon';
import { narcFile } from '@ss-link/system-nds/testing';
import { describe, expect, test, vi } from 'vitest';
import { type Live, play, zoneTable } from '../test/fake-game';
import { archive, fakeRom, flaky, personal } from '../test/fake-rom';

const [PATRAT, LILLIPUP, AUDINO, WATCHOG, DRILBUR, DUCKLETT, BASCULIN, FARFETCHD, HOUNDOUR, POOCHYENA] = [504, 506, 531, 505, 529, 580, 550, 83, 228, 261];
const [POTION, BERRY, GEM] = [17, 155, 548];

type Slots = { species: number; form?: number; min?: number; max?: number }[];
interface Lists {
  grass?: Slots;
  dark?: Slots;
  moving?: Slots;
  surf?: Slots;
  surfSpot?: Slots;
  fish?: Slots;
  fishSpot?: Slots;
  /** 1, una cueva; 2, un puente. */
  place?: number;
}
const SIZES = [
  ['grass', 12],
  ['dark', 12],
  ['moving', 12],
  ['surf', 5],
  ['surfSpot', 5],
  ['fish', 5],
  ['fishSpot', 5],
] as const;

/** Una tabla: cada lista repite lo suyo hasta llenar sus huecos. */
function table(lists: Lists): Uint8Array {
  const bytes = new Uint8Array(0xe8);
  const dv = new DataView(bytes.buffer);
  bytes[7] = lists.place ?? 0;
  let at = 8;
  SIZES.forEach(([name, size], i) => {
    const slots = lists[name];
    bytes[i] = slots ? 8 : 0;
    for (let n = 0; n < size; n++, at += 4) {
      const slot = slots?.[n % slots.length];
      if (!slot) continue;
      dv.setUint16(at, slot.species | ((slot.form ?? 0) << 11), true);
      bytes.set([slot.min ?? 5, slot.max ?? slot.min ?? 5], at + 2);
    }
  });
  return bytes;
}
const seasons = (...tables: Uint8Array[]) => new Uint8Array(Buffer.concat(tables));

function holding(...items: number[]): Uint8Array {
  const bytes = personal();
  items.forEach((item, i) => new DataView(bytes.buffer).setUint16(0x0c + i * 2, item, true));
  return bytes;
}

/** En esta puede haber un enjambre; en las demás, no. */
const SWARMS = 317;
const ROUTE = 320;
const TOWN = 389;
const SEASONAL = 113;
const CAVE = 195;
const BRIDGE = 253;
const TABLES = [
  table({
    grass: [
      { species: PATRAT, min: 2 },
      { species: LILLIPUP, min: 3, max: 4 },
    ],
    dark: [{ species: WATCHOG }],
    moving: [{ species: AUDINO }],
  }),
  seasons(...[PATRAT, LILLIPUP, PATRAT, AUDINO].map((species) => table({ grass: [{ species }], surf: [{ species: BASCULIN, form: 1, min: 5, max: 15 }] }))),
  table({ grass: [{ species: DRILBUR }], moving: [{ species: DRILBUR }], place: 1 }),
  table({
    moving: [{ species: DUCKLETT }],
    surfSpot: [{ species: BASCULIN }],
    fish: [{ species: BASCULIN }, { species: AUDINO }],
    fishSpot: [{ species: AUDINO }],
    place: 2,
  }),
];
const ZONES = zoneTable({ [SWARMS]: { wild: 0 }, [ROUTE]: { wild: 0 }, [SEASONAL]: { wild: 1 }, [CAVE]: { wild: 2 }, [BRIDGE]: { wild: 3 } });
const SPECIES = archive(669, {
  [PATRAT]: holding(POTION, BERRY, GEM),
  [WATCHOG]: holding(POTION, BERRY, GEM),
  [AUDINO]: holding(BERRY, BERRY, GEM),
  [FARFETCHD]: holding(0, BERRY),
});

const rom = ({ tables = TABLES, zones = ZONES } = {}) => fakeRom({ 'a/0/1/2': narcFile([zones]), 'a/0/1/6': SPECIES, 'a/1/2/6': narcFile(tables) });

function wildOf(live: Live, code = 'IRAS', reader = rom().reader) {
  const game = play(code, reader, live);
  const wild = game.capabilities.get(WILD_ENCOUNTERS);
  if (isUnavailable(wild)) throw new Error(wild.reason);
  return { ...game, wild };
}
/** Lo de ese mapa, cuando ya se ha leído de la ROM. */
async function here(live: Live, code?: string, reader?: ReturnType<typeof rom>['reader']): Promise<WildHere> {
  const { wild } = wildOf(live, code, reader);
  return vi.waitFor(() => {
    const now = wild.here();
    if ('unavailable' in now) throw new Error(now.reason);
    return now;
  });
}

describe('los salvajes del mapa', () => {
  test('cada método con sus especies, su nivel, su probabilidad y lo que llevan: en la hierba oscura, también lo más raro', async () => {
    expect(await here({ map: ROUTE })).toMatchObject({
      period: null,
      groups: [
        {
          method: 'grass',
          mons: [
            {
              species: PATRAT,
              min: 2,
              max: 2,
              chance: 50,
              items: [
                { item: POTION, chance: 50 },
                { item: BERRY, chance: 5 },
              ],
            },
            { species: LILLIPUP, min: 3, max: 4, chance: 50, items: [] },
          ],
        },
        {
          method: 'dark-grass',
          mons: [
            {
              species: WATCHOG,
              chance: 100,
              items: [
                { item: POTION, chance: 50 },
                { item: BERRY, chance: 5 },
                { item: GEM, chance: 1 },
              ],
            },
          ],
        },
        { method: 'shaking-grass', mons: [{ species: AUDINO, chance: 100, items: [{ item: BERRY, chance: 100 }] }] },
      ],
    });
  });

  test('lo que se mueve es polvo en una cueva y una sombra en un puente', async () => {
    expect((await here({ map: CAVE })).groups.map((g) => g.method)).toEqual(['grass', 'dust-cloud']);
    expect((await here({ map: BRIDGE })).groups.map((g) => g.method)).toEqual(['bridge-shadow', 'rippling-surf', 'super-rod', 'rippling-rod']);
  });

  test('la caña tiene sus propias probabilidades', async () => {
    const rod = (await here({ map: BRIDGE })).groups.find((g) => g.method === 'super-rod');
    expect(rod?.mons.map((m) => [m.species, m.chance])).toEqual([
      [BASCULIN, 56],
      [AUDINO, 44],
    ]);
  });

  test('la estación es la del juego, y solo se dice donde la tabla cambia con ella', async () => {
    const { wild, go } = wildOf({ map: SEASONAL, season: 1 });
    const now = () =>
      vi.waitFor(() => {
        const read = wild.here();
        if ('unavailable' in read) throw new Error(read.reason);
        return read;
      });
    expect(await now()).toMatchObject({
      period: 'summer',
      groups: [{ mons: [{ species: LILLIPUP }] }, { method: 'surf', mons: [{ species: BASCULIN, min: 5, max: 15, chance: 100 }] }],
    });
    go({ map: SEASONAL, season: 3 });
    expect(await now()).toMatchObject({ period: 'winter', groups: [{ mons: [{ species: AUDINO }] }, {}] });
  });

  test('un mapa sin tabla no tiene salvajes', async () => {
    expect(await here({ map: TOWN })).toEqual({ period: null, groups: [] });
  });

  test('en el título, mientras se lee o con una estación imposible, no se sabe', async () => {
    expect(wildOf({}).wild.here()).toMatchObject({ unavailable: true });
    const { wild } = wildOf({ map: ROUTE, season: 4 });
    expect(wild.here()).toMatchObject({ unavailable: true, reason: expect.stringContaining('Leyendo') });
    await vi.waitFor(() => expect(wild.here()).toMatchObject({ unavailable: true, reason: expect.stringContaining('estación') }));
  });

  test('una tabla que no cuadra no se enseña', async () => {
    for (const bad of [new Uint8Array(100), table({ grass: [{ species: 650 }] }), table({ grass: [{ species: PATRAT, min: 9, max: 3 }] })]) {
      const { wild } = wildOf({ map: ROUTE }, 'IRAS', rom({ tables: [bad, ...TABLES.slice(1)] }).reader);
      wild.here();
      await vi.waitFor(() => expect(wild.here()).toMatchObject({ unavailable: true, reason: expect.stringContaining('No se pueden leer') }));
    }
  });

  test('si falla la lectura, se vuelve a intentar', async () => {
    const { reader, fix } = flaky(rom().reader);
    const { wild } = wildOf({ map: ROUTE }, 'IRAS', reader);
    wild.here();
    expect(await wild.all!()).toBeNull();
    fix();
    await vi.waitFor(() => expect(wild.here()).toMatchObject({ groups: [{}, {}, {}] }));
    expect(await wild.all!()).toHaveLength(5);
  });
});

describe('los enjambres', () => {
  /** La marca de la Pokédex Nacional, desde la que los hay. */
  const NATIONAL = 2400;
  const swarmOf = (h: WildHere) => h.groups.find((g) => g.variant === 'swarm');

  test('si hoy toca aquí, quita el sitio a los demás, solo en la hierba normal', async () => {
    const now = await here({ map: SWARMS, flags: [NATIONAL], outbreak: 0 });
    expect(now.groups[0]).toMatchObject({
      method: 'grass',
      mons: [
        { species: FARFETCHD, min: 15, max: 55, chance: 40 },
        { species: PATRAT, chance: 30 },
        { species: LILLIPUP, chance: 30 },
      ],
    });
    expect(swarmOf(now)).toEqual({
      method: 'grass',
      variant: 'swarm',
      active: true,
      mons: [{ species: FARFETCHD, min: 15, max: 55, chance: 40, items: [{ item: BERRY, chance: 5 }] }],
    });
    expect(now.groups.find((g) => g.method === 'dark-grass')?.mons).toHaveLength(1);
  });

  test('si toca en otro sitio, o aún no los hay, la tabla es la de siempre y se dice que hoy no', async () => {
    for (const live of [{ flags: [NATIONAL], outbreak: 1 }, { outbreak: 0 }]) {
      const now = await here({ map: SWARMS, ...live });
      expect(now.groups[0].mons.map((m) => m.species)).toEqual([PATRAT, LILLIPUP]);
      expect(swarmOf(now)).toMatchObject({ active: false });
    }
  });

  test('cada edición tiene los suyos', async () => {
    const zones = zoneTable({ 348: { wild: 0 } });
    const species = async (code: string) => swarmOf(await here({ map: 348 }, code, rom({ zones }).reader))?.mons[0].species;
    expect(await species('IRAS')).toBe(POOCHYENA);
    expect(await species('IRBS')).toBe(HOUNDOUR);
  });

  test('donde no hay hierba no hay enjambre', async () => {
    expect(swarmOf(await here({ map: SWARMS }, 'IRAS', rom({ zones: zoneTable({ [SWARMS]: { wild: 3 } }) }).reader))).toBeUndefined();
  });
});

describe('los de todos los mapas', () => {
  test('por número de mapa; lo que cambia con la estación, una vez por estación', async () => {
    const areas = await wildOf({}).wild.all!();
    expect(areas?.map((a) => a.mapId)).toEqual([SEASONAL, CAVE, BRIDGE, SWARMS, ROUTE]);
    expect(areas?.[0].groups.map((g) => [g.method, g.variant, g.period, g.mons[0].species])).toEqual([
      ['grass', undefined, 'spring', PATRAT],
      ['grass', undefined, 'summer', LILLIPUP],
      ['grass', undefined, 'autumn', PATRAT],
      ['grass', undefined, 'winter', AUDINO],
      ['surf', undefined, undefined, BASCULIN],
    ]);
  });

  test('el enjambre no dice si es hoy, y la hierba es la de siempre', async () => {
    const route = (await wildOf({ map: SWARMS, flags: [2400] }).wild.all!())?.find((a) => a.mapId === SWARMS);
    expect(route?.groups[0].mons.map((m) => m.species)).toEqual([PATRAT, LILLIPUP]);
    const swarm = route?.groups.find((g) => g.variant === 'swarm');
    expect(swarm).toMatchObject({ mons: [{ species: FARFETCHD }] });
    expect(swarm).not.toHaveProperty('active');
  });

  test('en un idioma sin datos también se buscan, sin enjambres, y lo del mapa dice que no se sabe', async () => {
    const { wild } = wildOf({ map: SWARMS }, 'IRAJ');
    expect((await wild.all!())?.flatMap((a) => a.groups).some((g) => g.variant)).toBe(false);
    expect(wild.here()).toMatchObject({ unavailable: true });
  });

  test('una ROM con otro número de mapas o sin las tablas: null', async () => {
    expect(await wildOf({}, 'IRAS', rom({ zones: zoneTable({}, 426) }).reader).wild.all!()).toBeNull();
    expect(await wildOf({}, 'IRAS', fakeRom({ 'a/0/1/2': narcFile([ZONES]) }).reader).wild.all!()).toBeNull();
  });
});
