// Los objetos del mapa, con una ROM y una partida puestas a mano.
import { isUnavailable } from '@ss-link/core';
import { MAP_ITEMS, type MapItem } from '@ss-link/family-pokemon';
import { expect, test, vi } from 'vitest';
import { FakeCartridge, type FakeEvents } from '../test/fake-cartridge';
import { FakeGame, sessionOf } from '../test/fake-game';

const [POTION, NUGGET, ROD, TM, FLUTE] = [13, 110, 262, 297, 350];
const [FLAGS, TREES] = [0x1270, 0x169c];
/** Una marca cualquiera de las que valen. */
const GOT = 0x101;

const half = (value: number) => [value & 0xff, value >> 8];
const load = (item: number, count: number) => [0x1a, 0x00, 0x80, ...half(item), 0x1a, 0x01, 0x80, ...half(count)];
const finds = (item: number, count = 1) => [...load(item, count), 0x09, 1, 0x02];
const gives = (item: number, count = 1) => [...load(item, count), 0x09, 0];
const set = (flag: number) => [0x29, ...half(flag)];
const clear = (flag: number) => [0x2a, ...half(flag)];
const hasIt = (flag: number, to: number) => [0x2b, ...half(flag), 0x06, 1, { to }];
/** Si no cabía en la bolsa. */
const noRoom = (to: number) => [0x21, 0x0d, 0x80, 0, 0, 0x06, 1, { to }];
const END = 0x02;

/** La partida: las marcas puestas, y los árboles (baya, estado y cuántas da). */
function playing({
  map = 0x0013,
  flags = [],
  trees = {},
}: { map?: number; flags?: readonly number[]; trees?: Record<number, readonly [berry: number, stage: number, count: number]> } = {}): FakeGame {
  const game = new FakeGame().playing(map >> 8, map & 0xff, 3, 10);
  const bytes = new Uint8Array(0x12c);
  for (const flag of flags) bytes[flag >> 3] |= 1 << (flag & 7);
  game.saved(FLAGS, bytes);
  for (const [tree, [berry, stage, count]] of Object.entries(trees)) game.saved(TREES + Number(tree) * 8, [berry, stage, 0, 0, count]);
  return game;
}

const open = (game: FakeGame, rom: FakeCartridge) => {
  const cap = sessionOf(game, undefined, rom.rom).ctx.capabilities.get(MAP_ITEMS);
  if (isUnavailable(cap)) throw new Error(cap.reason);
  return cap;
};
/** Los del mapa, cuando ya se ha leído la ROM. */
async function here(game: FakeGame, rom: FakeCartridge): Promise<MapItem[]> {
  const cap = open(game, rom);
  return vi.waitFor(() => {
    const now = cap.here();
    if (isUnavailable(now)) throw new Error(now.reason);
    return now;
  });
}
/** Con esos eventos en el mapa. */
const on = (rom: FakeCartridge, events: FakeEvents, game = playing()) => here(game, rom.events(0, 0x13, events));
const brief = (items: MapItem[]) => items.map((i) => [i.kind, i.item, i.taken]);

test('los del suelo y los ocultos: qué, cuántos, dónde y si ya están cogidos', async () => {
  const rom = new FakeCartridge();
  const events: FakeEvents = {
    people: [
      { x: 5, y: 6, script: rom.script(...finds(POTION)), flag: 0x3e8 },
      { x: 7, y: 8, script: rom.script(...finds(NUGGET, 3)), flag: 0x3e9 },
    ],
    signs: [
      { x: 9, y: 1, hidden: [NUGGET, 4] },
      { x: 9, y: 2, hidden: [POTION, 5] },
    ],
  };
  expect(await on(rom, events, playing({ flags: [0x3e9, 0x1f4 + 5] }))).toEqual([
    { kind: 'ball', item: POTION, count: 1, x: 5, y: 6, taken: false },
    { kind: 'ball', item: NUGGET, count: 3, x: 7, y: 8, taken: true },
    { kind: 'hidden', item: NUGGET, count: 1, x: 9, y: 1, taken: false },
    { kind: 'hidden', item: POTION, count: 1, x: 9, y: 2, taken: true },
  ]);
});

test('un regalo: la primera marca que se pone después, aunque antes haya que ver si cabe', async () => {
  const rom = new FakeCartridge();
  const full = rom.script(0x6c, END);
  const thanks = rom.script(0x6a, 0x6c, END);
  const script = rom.script(0x6a, 0x5a, ...hasIt(GOT, thanks), ...gives(ROD), ...noRoom(full), ...set(GOT), ...set(GOT + 1), 0x6c, END);
  const events = { people: [{ x: 4, y: 4, script }] };
  expect(await on(rom, events)).toEqual([{ kind: 'gift', item: ROD, count: 1, x: 4, y: 4, taken: false }]);
  expect(await on(rom, events, playing({ flags: [GOT + 1] }))).toMatchObject([{ taken: false }]);
  expect(await on(rom, events, playing({ flags: [GOT] }))).toMatchObject([{ taken: true }]);
});

test('sigue las llamadas, los saltos y lo que viene tras un combate', async () => {
  const rom = new FakeCartridge();
  const give = rom.script(...gives(TM), ...set(GOT), 0x03);
  const after = rom.script(0x04, { to: give }, END);
  const text = rom.script(0xff);
  const script = rom.script(0x5c, 1, 9, 1, 0, 0, { to: text }, { to: text }, { to: after }, END);
  expect(brief(await on(rom, { people: [{ x: 1, y: 1, script }] }, playing({ flags: [GOT] })))).toEqual([['gift', TM, true]]);
});

test('o la que se pone justo antes de darlo, sin que se pueda llegar por otro lado', async () => {
  const rom = new FakeCartridge();
  const pink = rom.script(...set(GOT), ...gives(POTION), END);
  const prize = rom.script(...gives(NUGGET), END);
  const script = rom.script(...hasIt(0x200, pink), ...hasIt(0x201, prize), ...set(GOT + 1), 0x05, { to: prize });
  expect(brief(await on(rom, { people: [{ x: 1, y: 1, script }] }))).toEqual([['gift', POTION, false]]);
});

test('la marca de otro objeto no vale para el de antes', async () => {
  const rom = new FakeCartridge();
  const script = rom.script(...gives(NUGGET), ...gives(POTION), ...set(GOT), END);
  expect(brief(await on(rom, { people: [{ x: 1, y: 1, script }] }))).toEqual([['gift', POTION, false]]);
});

test('no valen las que esconden a alguien en cualquier mapa, las que el guion borra ni las que duran lo que el mapa', async () => {
  const rom = new FakeCartridge().events(3, 2, { people: [{ x: 1, y: 1, flag: 0x300 }] });
  const giver = (...flags: number[]) => rom.script(...gives(POTION), ...flags.flatMap(set), END);
  const errand = rom.script(...gives(NUGGET), ...set(0x12b), ...clear(0x12b), END);
  const people = [giver(0x300), giver(0x1f), errand, giver(0x300, 0x1f, GOT)].map((script, x) => ({ x, y: 1, script }));
  expect(await on(rom, { people })).toEqual([{ kind: 'gift', item: POTION, count: 1, x: 3, y: 1, taken: false }]);
});

test('no salen los que no se sabe cuáles son, ni los de un guion que está en muchos mapas', async () => {
  const rom = new FakeCartridge();
  const random = rom.script(...gives(0x800d), ...set(GOT), END);
  const everywhere = rom.script(...gives(POTION), ...set(GOT), END);
  for (const map of [1, 2]) rom.events(5, map, { people: [{ x: 1, y: 1, script: everywhere }] });
  expect(
    await on(rom, {
      people: [
        { x: 1, y: 1, script: random },
        { x: 2, y: 1, script: everywhere },
      ],
    }),
  ).toEqual([]);
});

test('lo que da una escena no tiene casilla, y lo que se coge de un cartel es del suelo', async () => {
  const rom = new FakeCartridge();
  const giver = (item: number, flag: number) => rom.script(...gives(item), ...set(flag), END);
  const events = {
    signs: [{ x: 2, y: 3, script: giver(NUGGET, GOT) }],
    steps: [{ x: 1, y: 1, script: giver(TM, GOT + 1) }],
    onEnter: giver(ROD, GOT + 2),
    onFrame: [giver(FLUTE, GOT + 3)],
  };
  const items = await on(rom, events);
  expect(items.map((i) => [i.kind, i.item, i.x, i.y])).toEqual([
    ['ball', NUGGET, 2, 3],
    ['gift', TM, null, null],
    ['gift', ROD, null, null],
    ['gift', FLUTE, null, null],
  ]);
});

test('el mismo, por dos caminos o en dos sitios, es uno', async () => {
  const rom = new FakeCartridge();
  const other = rom.script(...gives(POTION), ...set(GOT), END);
  const script = rom.script(...hasIt(0x200, other), ...gives(POTION), ...set(GOT + 1), END);
  const events = {
    people: [
      { x: 1, y: 1, script },
      { x: 2, y: 1, script: other },
    ],
  };
  expect(await on(rom, events, playing({ flags: [GOT] }))).toMatchObject([{ item: POTION, x: 1, taken: true }]);
});

test('las bayas: con las maduras que tiene, y sin ellas, cogida', async () => {
  const rom = new FakeCartridge().newTrees({ 1: 7, 2: 1, 3: 2 });
  const people = [1, 2, 3, 4].map((tree) => ({ x: tree, y: 1, tree }));
  // La 1, madura; la 2, creciendo y ya de otra baya; la 3, cogida; en la 4 nunca hubo nada.
  expect(await on(rom, { people }, playing({ trees: { 1: [7, 5, 2], 2: [3, 0x82, 0] } }))).toEqual([
    { kind: 'berry', item: 139, count: 2, x: 1, y: 1, taken: false },
    { kind: 'berry', item: 135, count: 1, x: 2, y: 1, taken: true },
    { kind: 'berry', item: 134, count: 1, x: 3, y: 1, taken: true },
  ]);
});

test('sin el guion que planta los árboles salen los que tienen algo', async () => {
  const people = [1, 2].map((tree) => ({ x: tree, y: 1, tree }));
  expect(await on(new FakeCartridge(), { people }, playing({ trees: { 1: [7, 5, 2] } }))).toMatchObject([{ item: 139 }]);
});

test('un guion que no se entiende no tapa lo demás', async () => {
  const rom = new FakeCartridge();
  const people = [
    { x: 1, y: 1, script: rom.script(0xfe) },
    { x: 2, y: 1, script: rom.script(...finds(POTION)), flag: 0x3e8 },
    { x: 3, y: 1 },
  ];
  expect(brief(await on(rom, { people }))).toEqual([['ball', POTION, false]]);
});

test('un mapa sin objetos da una lista vacía, y uno que no está en la ROM no se lee', async () => {
  expect(await on(new FakeCartridge(), {})).toEqual([]);
  const cap = open(playing({ map: 0x0014 }), new FakeCartridge().events(0, 0x13, {}));
  expect(cap.here()).toEqual({ unavailable: true, reason: 'Leyendo los objetos del mapa' });
  await vi.waitFor(() => expect(cap.here()).toEqual({ unavailable: true, reason: 'No se pueden leer los objetos de este mapa' }));
});

test('sin empezar la partida no hay objetos, y al cambiar de mapa salen los suyos', async () => {
  const rom = new FakeCartridge();
  const ball = (item: number) => ({ people: [{ x: 1, y: 1, script: rom.script(...finds(item)), flag: 0x3e8 }] });
  rom.events(0, 0x13, ball(POTION)).events(1, 4, ball(NUGGET));
  const game = playing().title();
  const cap = open(game, rom);
  expect(isUnavailable(cap.here())).toBe(true);
  game.playing(0, 0x13, 1, 1);
  await vi.waitFor(() => expect(cap.here()).toMatchObject([{ item: POTION }]));
  game.playing(1, 4, 1, 1);
  await vi.waitFor(() => expect(cap.here()).toMatchObject([{ item: NUGGET }]));
});

test('un fallo de lectura no deja el mapa sin objetos: se vuelve a pedir', async () => {
  const rom = new FakeCartridge();
  rom.events(0, 0x13, { people: [{ x: 1, y: 1, script: rom.script(...finds(POTION)), flag: 0x3e8 }] });
  let fails = 1;
  const read: FakeCartridge['rom']['read'] = (at, size) => (fails-- > 0 ? Promise.reject(new Error('disco')) : rom.rom.read(at, size));
  const cap = sessionOf(playing(), undefined, { read }).ctx.capabilities.get(MAP_ITEMS);
  if (isUnavailable(cap)) throw new Error(cap.reason);
  await vi.waitFor(() => expect(cap.here()).toMatchObject([{ item: POTION }]));
});
