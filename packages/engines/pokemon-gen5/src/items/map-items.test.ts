import { isUnavailable } from '@ss-link/core';
import { MAP_ITEMS, type MapItem } from '@ss-link/family-pokemon';
import { narcFile } from '@ss-link/system-nds/testing';
import { describe, expect, test, vi } from 'vitest';
import { type Live, play, zoneTable } from '../test/fake-game';
import { archive, fakeRom, flaky } from '../test/fake-rom';

const [POTION, POWDER, CANDY, FOSSIL, LETTER] = [17, 23, 50, 572, 623];
const [ROUTE, TOWN] = [317, 389];

const u16 = (...values: number[]) => values.flatMap((v) => [v & 0xff, v >> 8]);
const u32 = (v: number) => u16(v & 0xffff, v >>> 16);

/** Un personaje, un cartel o una puerta: lo que se usa de cada uno en su sitio. */
const person = ({ script, flag = 0, x = 0, z = 0 }: { script: number; flag?: number; x?: number; z?: number }) => [
  ...u16(0, 110, 0, 0, flag, script),
  ...new Array(16).fill(0),
  ...u16(x, z),
  ...u32(0),
];
const sign = ({ script, x = 0, z = 0, rail = 0 }: { script: number; x?: number; z?: number; rail?: number }) => [
  ...u16(script, 2, 4, rail),
  ...u32(x),
  ...u32(z),
  ...u32(0),
];
const eventsOf = (signs: number[][], people: number[][]) => {
  const body = [signs.length, people.length, 0, 0, ...signs.flat(), ...people.flat()];
  return new Uint8Array([...u32(body.length), ...body, ...u32(0)]);
};

/** Un archivo de guiones: dónde empieza cada uno, contado desde detrás de su casilla, la marca del final y el código. */
function scriptsOf(...scripts: number[][]): Uint8Array {
  const list: number[] = [];
  let at = scripts.length * 4 + 2;
  scripts.forEach((code, i) => {
    list.push(...u32(at - (i * 4 + 4)));
    at += code.length;
  });
  return new Uint8Array([...list, ...u16(0xfd13), ...scripts.flat()]);
}
const GIVE = 2805;
const give = (item: number, count = 1, how = GIVE) => u16(0x2a, 0x8000, item, 0x2a, 0x8001, count, 0x1c, how, 0x0a, 0x8001, 0x0a, 0x8000);
/** Lo que un personaje da una sola vez: el guion común recibe la marca, la mira y la pone. */
const giveOnce = (item: number, flag: number, count = 1) =>
  u16(0x2a, 0x8000, item, 0x2a, 0x8001, count, 0x2a, 0x8002, flag, 0x2a, 0x8003, 0, 0x2a, 0x8004, 1, 0x2a, 0x8005, 1, 0xcc, 0x8006, 0x1c, 2800);
const setFlag = (flag: number) => u16(0x23, flag);
const clearFlag = (flag: number) => u16(0x24, flag);
/** Una orden cualquiera de tres bytes: las siguientes ya no caen en par. */
const TALK = [0x3c, 0, 4];
const END = u16(0x2f, 2);

const GROUND = scriptsOf([...u16(0x2e, 0x28, 0x800c, POTION, 0x28, 0x800d, 1), ...END], [...u16(0x2e, 0x28, 0x800c, POWDER, 0x28, 0x800d, 3), ...END]);
const HIDDEN = scriptsOf([...u16(0x2e, 0x2a, 0x8000, CANDY, 0x2a, 0x8001, 1, 0x2a, 0x8002, 900), ...END]);

function rom({ events, scripts = scriptsOf(END), zones, others = [] }: { events: Uint8Array; scripts?: Uint8Array; zones?: Uint8Array; others?: number[][] }) {
  return fakeRom({
    'a/0/1/2': narcFile([zones ?? zoneTable({ [ROUTE]: { events: 1, scripts: 2 }, [TOWN]: { events: 3, scripts: 4 } })]),
    'a/1/2/5': archive(5, { 0: eventsOf([], []), 1: events, 3: eventsOf([], others) }),
    'a/0/5/7': archive(870, { 2: scripts, 4: scriptsOf(END), 864: GROUND, 865: HIDDEN }),
  }).reader;
}

function itemsOf(reader: ReturnType<typeof rom>, live: Live = { map: ROUTE }, code = 'IRAS') {
  const game = play(code, reader, live);
  const items = game.capabilities.get(MAP_ITEMS);
  if (isUnavailable(items)) throw new Error(items.reason);
  return { ...game, items };
}
async function here(reader: ReturnType<typeof rom>, live?: Live): Promise<MapItem[]> {
  const { items } = itemsOf(reader, live);
  return vi.waitFor(() => {
    const now = items.here();
    if ('unavailable' in now) throw new Error(now.reason);
    return now;
  });
}
const nothing = eventsOf([], []);

describe('los del suelo y los ocultos', () => {
  const events = eventsOf(
    [sign({ script: 8000, x: 760, z: 756 }), sign({ script: 9 })],
    [person({ script: 7001, flag: 1230, x: 720, z: 719 }), person({ script: 2 })],
  );

  test('salen de los eventos del mapa y de los guiones comunes, con su casilla', async () => {
    expect(await here(rom({ events }))).toEqual([
      { kind: 'ball', item: POWDER, count: 3, taken: false, x: 720, y: 719 },
      { kind: 'hidden', item: CANDY, count: 1, taken: false, x: 760, y: 756 },
    ]);
  });

  test('cogidos, con su marca: la que esconde la bola y la que nombra el guion del oculto', async () => {
    const taken = async (flags: number[]) => (await here(rom({ events }), { map: ROUTE, flags })).map((i) => i.taken);
    expect(await taken([1230])).toEqual([true, false]);
    expect(await taken([900])).toEqual([false, true]);
  });

  test('un oculto con dos carteles es uno solo, y el que está sobre raíles no dice su casilla', async () => {
    const twice = [sign({ script: 8000, x: 5, z: 6, rail: 1 }), sign({ script: 8000, x: 5, z: 6, rail: 1 })];
    expect(await here(rom({ events: eventsOf(twice, []) }))).toMatchObject([{ kind: 'hidden', x: null, y: null }]);
  });

  test('un número que no tiene guion no es nada', async () => {
    expect(await here(rom({ events: eventsOf([sign({ script: 8001 })], [person({ script: 7002, flag: 5 })]) }))).toEqual([]);
  });
});

describe('los regalados', () => {
  test('con la marca que se pone después de darlo, en la casilla de quien lo da', async () => {
    const scripts = scriptsOf(END, [...TALK, ...give(CANDY, 2), ...TALK, ...setFlag(118), ...END]);
    const events = eventsOf([], [person({ script: 2, x: 10, z: 20 })]);
    expect(await here(rom({ events, scripts }))).toEqual([{ kind: 'gift', item: CANDY, count: 2, taken: false, x: 10, y: 20 }]);
    expect(await here(rom({ events, scripts }), { map: ROUTE, flags: [118] })).toMatchObject([{ taken: true }]);
  });

  test('si lo da una escena, sin casilla', async () => {
    expect(await here(rom({ events: nothing, scripts: scriptsOf([...give(CANDY), ...setFlag(118), ...END]) }))).toMatchObject([{ x: null, y: null }]);
  });

  test('sin marca, o dado de otra manera, no sale', async () => {
    const scripts = scriptsOf([...give(CANDY), ...END], [...give(POTION, 1, 10110), ...setFlag(118), ...END], [...TALK, ...setFlag(119), ...END]);
    expect(await here(rom({ events: nothing, scripts }))).toEqual([]);
  });

  test('no vale la marca que esconde a alguien en cualquier mapa, sino la siguiente', async () => {
    const scripts = scriptsOf([...give(CANDY), ...setFlag(565), ...setFlag(2420), ...END]);
    const reader = () => rom({ events: nothing, scripts, others: [person({ script: 1, flag: 565 })] });
    expect(await here(reader(), { map: ROUTE, flags: [565] })).toMatchObject([{ taken: false }]);
    expect(await here(reader(), { map: ROUTE, flags: [2420] })).toMatchObject([{ taken: true }]);
  });

  test('ni la que el mismo archivo borra: dice que lo llevas encima, no que ya lo tuviste', async () => {
    const scripts = scriptsOf([...give(LETTER), ...setFlag(320), ...setFlag(318), ...END], [...TALK, ...clearFlag(320), ...END]);
    expect(await here(rom({ events: nothing, scripts }), { map: ROUTE, flags: [320] })).toMatchObject([{ item: LETTER, taken: false }]);
    expect(await here(rom({ events: nothing, scripts }), { map: ROUTE, flags: [318] })).toMatchObject([{ taken: true }]);
  });

  // La Poké Ball de Pueblo Terracota (#416).
  test('el que recibe su marca antes de darlo, con ella, aunque después se ponga otra', async () => {
    const scripts = scriptsOf([...giveOnce(CANDY, 109, 3), ...setFlag(118), ...END]);
    const reader = () => rom({ events: eventsOf([], [person({ script: 1, x: 4, z: 6 })]), scripts });
    expect(await here(reader(), { map: ROUTE, flags: [118] })).toEqual([{ kind: 'gift', item: CANDY, count: 3, taken: false, x: 4, y: 6 }]);
    expect(await here(reader(), { map: ROUTE, flags: [109] })).toMatchObject([{ taken: true }]);
  });

  test('si su marca no vale o el objeto lo dice una variable, no sale, ni se queda con la marca de después', async () => {
    const scripts = scriptsOf([...giveOnce(CANDY, 565), ...setFlag(118), ...END], [...giveOnce(0x802a, 110), ...setFlag(119), ...END]);
    expect(await here(rom({ events: nothing, scripts, others: [person({ script: 1, flag: 565 })] }))).toEqual([]);
  });

  test('cada regalo, con la suya: la del siguiente no le vale', async () => {
    const scripts = scriptsOf([...give(FOSSIL), ...TALK, ...give(CANDY), ...setFlag(145), ...END]);
    expect((await here(rom({ events: nothing, scripts }))).map((i) => i.item)).toEqual([CANDY]);
  });

  test('el mismo, por dos caminos del guion, es uno solo', async () => {
    const scripts = scriptsOf([...give(CANDY), ...setFlag(145), ...TALK, ...give(CANDY), ...setFlag(145), ...END]);
    expect(await here(rom({ events: nothing, scripts }))).toHaveLength(1);
  });

  // La MT82 del gimnasio de Ciudad Caolín: cada edición tiene su líder, con su marca, y la da el mismo guion.
  test('el mismo, con una marca en cada camino, es uno solo, cogido con cualquiera de ellas', async () => {
    const scripts = scriptsOf([...give(CANDY), ...setFlag(2425), ...TALK, ...give(CANDY), ...setFlag(2424), ...END]);
    const taken = async (flags: number[]) => (await here(rom({ events: nothing, scripts }), { map: ROUTE, flags })).map((i) => i.taken);
    expect(await taken([])).toEqual([false]);
    expect(await taken([2425])).toEqual([true]);
    expect(await taken([2424])).toEqual([true]);
  });

  test('el mismo, de dos personajes con marcas distintas, son dos', async () => {
    const scripts = scriptsOf([...give(CANDY), ...setFlag(145), ...END], [...give(CANDY), ...setFlag(146), ...END]);
    expect((await here(rom({ events: nothing, scripts }), { map: ROUTE, flags: [146] })).map((i) => i.taken)).toEqual([false, true]);
  });
});

describe('cuándo se sabe', () => {
  test('en el título no, y al cambiar de mapa se leen los del nuevo', async () => {
    const reader = rom({ events: eventsOf([sign({ script: 8000 })], []), others: [person({ script: 7000, flag: 1 })] });
    const { items, go } = itemsOf(reader, {});
    expect(items.here()).toMatchObject({ unavailable: true });
    go({ map: ROUTE });
    expect(items.here()).toMatchObject({ unavailable: true, reason: expect.stringContaining('Leyendo') });
    await vi.waitFor(() => expect(items.here()).toMatchObject([{ kind: 'hidden' }]));
    go({ map: TOWN });
    await vi.waitFor(() => expect(items.here()).toMatchObject([{ kind: 'ball', item: POTION }]));
  });

  test('unos eventos cortados o una ROM con otras zonas no dan una lista vacía: no se sabe', async () => {
    const cut = eventsOf([sign({ script: 8000 })], []).slice(0, 12);
    for (const reader of [rom({ events: cut }), rom({ events: nothing, zones: zoneTable({}, 426) })]) {
      const { items } = itemsOf(reader);
      items.here();
      await vi.waitFor(() => expect(items.here()).toMatchObject({ unavailable: true, reason: expect.stringContaining('No se pueden leer') }));
    }
  });

  test('si falla la lectura, se vuelve a intentar', async () => {
    const { reader, fix } = flaky(rom({ events: eventsOf([sign({ script: 8000 })], []) }));
    const { items } = itemsOf(reader);
    items.here();
    await new Promise((r) => setTimeout(r, 5));
    expect(items.here()).toMatchObject({ reason: expect.stringContaining('Leyendo') });
    fix();
    await vi.waitFor(() => expect(items.here()).toMatchObject([{ kind: 'hidden' }]));
  });

  test('en un idioma sin datos no se sabe', () => {
    const items = play('IRAJ', rom({ events: nothing }), { map: ROUTE }).capabilities.get(MAP_ITEMS);
    expect(isUnavailable(items) ? items : items.here()).toMatchObject({ unavailable: true });
  });
});
