import { CapabilityRegistry, type CoreEvents, EventBus, isUnavailable, MEMORY, PortRegistry, ROM } from '@ss-link/core';
import { WILD_ENCOUNTERS, type WildEncounters, type WildHere } from '@ss-link/family-pokemon';
import { expect, test } from 'vitest';
import { gen6Engine } from '../index';
import { FakeGame } from '../test/fake-game';
import { lz11File } from '@ss-link/system-3ds/testing';
import { archive, fakeRom, fieldModule, mapFile, maps, ROM_FILES } from '../test/fake-rom';
import { openMapFile } from '../map-file';
import { TABLES, tableGroups } from './table';

/** Los datos de una especie: lo que lleva. */
const species = (common = 0, rare = 0) => {
  const data = new Uint8Array(0x40);
  new DataView(data.buffer).setUint16(0x0c, common, true);
  new DataView(data.buffer).setUint16(0x0e, rare, true);
  return data;
};
const times = <T>(n: number, value: T) => Array.from({ length: n }, () => value);
/** Bunnelby en los nueve huecos de 10, y uno de cada en los de 5, 4 y 1. */
const LAND = [...times(8, [659, 2] as const), [659, 4] as const, [16, 3] as const, [25, 3, 5] as const, [664, 2, 2, 30] as const];
/** Tres hordas: dos de una especie y una con dos. */
const HORDES = [...times(5, [316, 5] as const), ...times(5, [559, 5] as const), ...times(4, [311, 6] as const), [312, 6] as const];
const PERSONAL = archive(800, { 16: species(0, 230), 25: species(5, 5), 659: species(7, 8) });
const romWith = (files: Record<number, Uint8Array>, more: Record<string, Uint8Array> = {}) =>
  fakeRom({ ...ROM_FILES, 'a/0/1/2': maps({ 259: 12 }, 360, files), 'a/2/1/8': PERSONAL, ...more });

function open(rom: ReturnType<typeof fakeRom>, game = new FakeGame()) {
  const identity = { sha1: '0', header: { title: 'Pokémon Y', gameCode: 'EK2A' }, systemId: '3ds' };
  const match = gen6Engine.identify(identity)!;
  const [capabilities, ports] = [new CapabilityRegistry(), new PortRegistry()];
  ports.set(MEMORY, game.memory);
  ports.set(ROM, rom.reader);
  gen6Engine.activate({ locale: 'es', rom: identity, match, capabilities, ports, events: new EventBus<CoreEvents>(), memory: () => null }, match);
  const wild = capabilities.get(WILD_ENCOUNTERS);
  if (isUnavailable(wild)) throw new Error(wild.reason);
  return { wild, game, rom };
}
/** Los del mapa actual, cuando se hayan leído. */
async function read(wild: WildEncounters): Promise<WildHere> {
  for (let i = 0; i < 50; i++) {
    const now = wild.here();
    if (!isUnavailable(now)) return now;
    await new Promise((r) => setTimeout(r, 1));
  }
  throw new Error('No contesta');
}

test('los del mapa actual: cada especie una vez, con sus niveles, su probabilidad y lo que lleva', async () => {
  const { wild } = open(romWith({ 259: mapFile({ grass: { kind: 1, slots: LAND } }) }));
  expect(isUnavailable(wild.here())).toBe(true); // aún se leen
  expect(await read(wild)).toEqual({
    period: null,
    groups: [
      {
        method: 'grass',
        mons: [
          {
            species: 659,
            min: 2,
            max: 4,
            chance: 90,
            items: [
              { item: 7, chance: 50 },
              { item: 8, chance: 5 },
            ],
          },
          { species: 16, min: 3, max: 3, chance: 5, items: [{ item: 230, chance: 5 }] },
          { species: 25, min: 3, max: 5, chance: 4, items: [{ item: 5, chance: 100 }] },
          { species: 664, min: 2, max: 2, chance: 1, items: [] },
        ],
      },
    ],
  });
});

test('las hordas: cuántas veces salen, y cada especie con la probabilidad de las suyas', async () => {
  const { wild } = open(romWith({ 259: mapFile({ grass: { kind: 1, slots: LAND }, horde: { kind: 10, slots: HORDES } }) }));
  const { groups } = await read(wild);
  expect(groups.map((g) => [g.method, g.rate])).toEqual([
    ['grass', undefined],
    ['horde', 10],
  ]);
  expect(groups[1].mons.map((m) => [m.species, m.chance])).toEqual([
    [316, 60],
    [559, 35],
    [311, 5],
    [312, 5],
  ]);
});

test('cada grupo de la tabla, con sus probabilidades', async () => {
  const land = times(12, [1, 10] as const);
  const water = [1, 2, 3, 4, 5].map((s) => [s, 20] as const);
  const rod = [1, 2, 3].map((s) => [s, 20] as const);
  const { wild } = open(
    romWith({
      259: mapFile({
        yellow: { kind: 2, slots: land },
        purple: { kind: 3, slots: land },
        red: { kind: 4, slots: land },
        rough: { kind: 7, slots: land },
        surf: { kind: 9, slots: water },
        rock: { kind: 1, slots: water },
        oldRod: { kind: 50, slots: rod },
        goodRod: { kind: 50, slots: rod },
        superRod: { kind: 50, slots: rod },
      }),
    }),
  );
  expect((await read(wild)).groups.map((g) => [g.method, g.mons.map((m) => m.chance)])).toEqual([
    ['yellow-flowers', [100]],
    ['purple-flowers', [100]],
    ['red-flowers', [100]],
    ['rough-terrain', [100]],
    ['surf', [50, 30, 15, 4, 1]],
    ['rock-smash', [50, 30, 15, 4, 1]],
    ['old-rod', [60, 35, 5]],
    ['good-rod', [60, 35, 5]],
    ['super-rod', [60, 35, 5]],
  ]);
});

test('un mapa sin tabla no tiene salvajes; una que no cuadra no se enseña', async () => {
  expect(await read(open(romWith({ 259: mapFile() })).wild)).toEqual({ period: null, groups: [] });
  const bad = open(romWith({ 259: mapFile({ grass: { kind: 1, slots: times(12, [722, 5] as const) } }) })).wild;
  bad.here();
  await new Promise((r) => setTimeout(r, 30));
  expect(bad.here()).toEqual({ unavailable: true, reason: 'No se pueden leer los salvajes de este mapa' });
});

test('si la ROM falla al leer el mapa actual, se vuelve a intentar', async () => {
  const { wild, rom } = open(romWith({ 259: mapFile({ grass: { kind: 1, slots: LAND } }) }));
  rom.broken = true;
  wild.here();
  await new Promise((r) => setTimeout(r, 30));
  rom.broken = false;
  expect((await read(wild)).groups).toHaveLength(1);
});

const parseMap = (packed: Uint8Array) => {
  const file = openMapFile(packed);
  return file && tableGroups(TABLES.xy, file);
};

test('una tabla cortada o con niveles que no pueden ser no se lee', () => {
  const grass = (min: number, max: number) => mapFile({ grass: { kind: 1, slots: times(12, [659, min, max] as const) } });
  expect(parseMap(grass(2, 4))).toHaveLength(1);
  for (const [min, max] of [
    [0, 4],
    [5, 4],
    [5, 101],
  ])
    expect(parseMap(grass(min, max)), `${min}-${max}`).toBeNull();
  expect(parseMap(grass(2, 4).subarray(0, 40))).toBeNull();
  const short = new Uint8Array(0x100); // la tabla acabaría fuera del archivo
  const view = new DataView(short.buffer);
  view.setUint16(0, 0x4f5a, true);
  view.setUint32(0x10, 0x30, true);
  view.setUint32(0x14, 0x30 + 0x188, true);
  expect(parseMap(lz11File(short))).toBeNull();
});

test('todos los mapas, una sola vez; sin los que no tienen', async () => {
  const { wild, rom } = open(
    romWith({ 3: mapFile(), 5: mapFile({ surf: { kind: 9, slots: times(5, [72, 25] as const) } }), 259: mapFile({ grass: { kind: 1, slots: LAND } }) }),
  );
  const areas = await wild.all!();
  expect(areas?.map((a) => [a.mapId, a.groups.map((g) => g.method)])).toEqual([
    [5, ['surf']],
    [259, ['grass']],
  ]);
  const before = rom.reads;
  await wild.all!();
  expect(rom.reads).toBe(before);
});

test('si la ROM falla, null, y se vuelve a intentar', async () => {
  const { wild, rom } = open(romWith({ 259: mapFile({ grass: { kind: 1, slots: LAND } }) }));
  rom.broken = true;
  expect(await wild.all!()).toBeNull();
  rom.broken = false;
  expect(await wild.all!()).toHaveLength(1);
});

/** Un arbusto, una sombra en el suelo y uno que cae del techo: cada uno con su lista. */
const BUSH = { model: 0x2002, movement: 9 };
const SKY = { model: 0x2005, movement: 9 };
const CEILING = { model: 0x2006, movement: 9 };
const AMBUSHES = {
  'DllField.cro': fieldModule({
    0: [
      [543, 10, 40],
      [543, 11, 20],
      [543, 12, 20],
      [659, 10, 10],
      [659, 11, 5],
      [659, 12, 5],
    ],
    27: [[22, 57, 100]],
    61: [[168, 44, 100]],
  }),
};

test('los de arbustos, sombras y techos: la lista que dice cada uno, una vez por método, detrás de los de la tabla', async () => {
  const characters = [{ model: 3 }, { ...SKY, param: 27 }, { ...BUSH, param: 0 }, { ...BUSH, param: 0 }, { ...CEILING, param: 61 }];
  const { wild } = open(romWith({ 259: mapFile({ grass: { kind: 1, slots: LAND } }, characters) }, AMBUSHES));
  const { groups } = await read(wild);
  expect(groups.map((g) => g.method)).toEqual(['grass', 'bush', 'ceiling', 'sky-shadow']);
  expect(groups[1].mons).toEqual([
    { species: 543, min: 10, max: 12, chance: 80, items: [] },
    {
      species: 659,
      min: 10,
      max: 12,
      chance: 20,
      items: [
        { item: 7, chance: 50 },
        { item: 8, chance: 5 },
      ],
    },
  ]);
  expect(groups.slice(2).map((g) => g.mons.map((m) => [m.species, m.min]))).toEqual([[[168, 44]], [[22, 57]]]);
});

test('un personaje con el mismo aspecto que no está al acecho no cuenta: el ave legendaria', async () => {
  const { wild } = open(romWith({ 259: mapFile({}, [{ ...CEILING, movement: 0 }]) }, AMBUSHES));
  expect((await read(wild)).groups).toEqual([]);
});

test('si la lista de una emboscada no cuadra, no se enseña nada de ese mapa', async () => {
  for (const [slots, param] of [
    [[[543, 10, 40]], 0],
    [[[722, 10, 100]], 0],
    [[[543, 0, 100]], 0],
    [[[543, 10, 100]], 62],
  ] as const) {
    const { wild } = open(romWith({ 259: mapFile({}, [{ ...BUSH, param }]) }, { 'DllField.cro': fieldModule({ 0: slots }) }));
    wild.here();
    await new Promise((r) => setTimeout(r, 30));
    expect(wild.here(), `${slots}`).toEqual({ unavailable: true, reason: 'No se pueden leer los salvajes de este mapa' });
  }
});

test('los cubos de basura: cuántas veces traen un Pokémon, y los que solo salen un día de la semana', async () => {
  const areas = await open(romWith({ 318: mapFile(), 349: mapFile() })).wild.all!();
  const short = areas?.map((a) => [a.mapId, a.groups.map((g) => [g.method, g.rate, g.weekday, g.mons.map((m) => [m.species, m.min, m.max, m.chance])])]);
  expect(short).toEqual([
    [
      318,
      [
        ['trash-can', 40, undefined, [[569, 46, 50, 100]]],
        ['trash-can', 40, 4, [[354, 46, 50, 100]]],
      ],
    ],
    [
      349,
      [
        [
          'trash-can',
          40,
          undefined,
          [
            [568, 35, 35, 90],
            [569, 36, 38, 10],
          ],
        ],
        ['trash-can', 40, 2, [[479, 38, 38, 100]]],
      ],
    ],
  ]);
});
