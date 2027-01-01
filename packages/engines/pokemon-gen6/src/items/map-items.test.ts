import { CapabilityRegistry, type CoreEvents, EventBus, isUnavailable, MEMORY, PortRegistry, ROM } from '@ss-link/core';
import { MAP_ITEMS, type MapItem } from '@ss-link/family-pokemon';
import { expect, test } from 'vitest';
import { gen6Engine, loadVersions } from '../index';
import { FakeGame } from '../test/fake-game';
import { archive, type Character, fakeRom, mapFile, maps, ROM_FILES, type Sign } from '../test/fake-rom';
import { call, clearFlag, ifGame, scriptFile, setFlag } from '../test/fake-script';

const [POTION, REVIVE, HONEY, TM, STONE_X, STONE_Y] = [17, 28, 94, 392, 666, 671];
const HIDDEN = loadVersions()[0].hiddenItems!;
/** Nueve celdas que no son objetos, y detrás cada uno: qué, cuántos y su número. */
const list = (...items: [item: number, count: number][]) =>
  scriptFile({ data: [...Array<number>(9).fill(0), ...items.flatMap(([item, count], i) => [item, count, i])] });
/** Los ocultos del juego, que en la memoria son 151: los que no se dan están en el mapa 1. */
function hidden(game: FakeGame, items: { map: number; x: number; y: number }[]) {
  const table = new Uint8Array(151 * 14);
  const view = new DataView(table.buffer);
  for (let i = 0; i < 151; i++) {
    const { map, x, y } = items[i] ?? { map: 1, x: 0, y: 0 };
    [i, i + 1, x, 0, y, map, 128].forEach((v, j) => view.setUint16(i * 14 + j * 2, v, true));
  }
  game.put(HIDDEN, table);
}
type Script = Parameters<typeof scriptFile>[0];
interface World {
  characters?: Character[];
  signs?: Sign[];
  script?: Script;
  others?: Record<number, Uint8Array>;
  code?: string;
  game?: FakeGame;
}
function open({ characters, signs, script = {}, others = {}, code = 'EK2A', game = new FakeGame() }: World) {
  const common = archive(59, {
    17: list([POTION, 1], [REVIVE, 2]),
    26: scriptFile({ data: [...Array<number>(9).fill(0), ...Array.from({ length: 151 }, (_, i) => [HONEY, 1, i + 1]).flat()] }),
  });
  const file = mapFile({}, characters, { signs, script: scriptFile(script) });
  const rom = fakeRom({
    ...ROM_FILES,
    'a/0/1/2': maps({ 259: 12 }, 360, { ...Object.fromEntries(Array.from({ length: 360 }, (_, i) => [i, mapFile()])), ...others, 259: file }),
    'a/0/3/1': common,
  });
  const identity = { sha1: '0', header: { title: 'Pokémon', gameCode: code }, systemId: '3ds' };
  const match = gen6Engine.identify(identity)!;
  const [capabilities, ports] = [new CapabilityRegistry(), new PortRegistry()];
  ports.set(MEMORY, game.memory);
  ports.set(ROM, rom.reader);
  gen6Engine.activate({ locale: 'es', rom: identity, match, capabilities, ports, events: new EventBus<CoreEvents>(), memory: () => null }, match);
  const items = capabilities.get(MAP_ITEMS);
  if (isUnavailable(items)) throw new Error(items.reason);
  const read = async (): Promise<MapItem[]> => {
    for (let i = 0; i < 200; i++) {
      const now = items.here();
      if (!isUnavailable(now)) return now;
      await new Promise((r) => setTimeout(r, 1));
    }
    throw new Error('No contesta');
  };
  return { items, read, game, rom };
}
/** Por qué no los da, cuando ya no está leyendo. */
async function reason(items: { here(): unknown }): Promise<string | undefined> {
  for (let i = 0; i < 200; i++) {
    const now = items.here() as { reason?: string };
    if (now.reason !== 'Leyendo los objetos del mapa') return now.reason;
    await new Promise((r) => setTimeout(r, 1));
  }
}
const gift = (script: Script, characters: Character[] = [{ model: 50, script: 3, x: 10, y: 20 }], more: World = {}) =>
  open({ characters, script, ...more }).read();

test('los del suelo: el objeto de su guion, su casilla y si ya no está', async () => {
  const { read, game } = open({
    characters: [
      { model: 0x2000, flag: 1306, script: 7000, x: 459, y: 470 },
      { model: 0x2000, flag: 1307, script: 7001, x: 460, y: 471 },
      { model: 3, script: 3 },
    ],
  });
  game.flag(1307);
  expect(await read()).toEqual([
    { kind: 'ball', item: POTION, count: 1, taken: false, x: 459, y: 470 },
    { kind: 'ball', item: REVIVE, count: 2, taken: true, x: 460, y: 471 },
  ]);
  game.flag(1306);
  expect((await read()).map((i) => i.taken)).toEqual([true, true]);
});

test('los ocultos: los de este mapa, de la lista de la memoria', async () => {
  const game = new FakeGame();
  hidden(game, [
    { map: 259, x: 5, y: 6 },
    { map: 260, x: 1, y: 1 },
    { map: 259, x: 7, y: 8 },
  ]);
  game.flag(1103);
  expect(await open({ game }).read()).toEqual([
    { kind: 'hidden', item: HONEY, count: 1, taken: false, x: 5, y: 6 },
    { kind: 'hidden', item: HONEY, count: 1, taken: true, x: 7, y: 8 },
  ]);
});

test('un regalo: quién lo da, y la primera marca que se pone después', async () => {
  const { read, game } = open({
    characters: [{ model: 50, script: 3, x: 10, y: 20 }],
    script: { functions: { talk: [call('give', TM, 1, 1), setFlag(480), setFlag(481)], start: [call('talk')] }, scripts: { 3: 'start' } },
  });
  expect(await read()).toEqual([{ kind: 'gift', item: TM, count: 1, taken: false, x: 10, y: 20 }]);
  game.flag(481);
  expect((await read())[0].taken).toBe(false);
  game.flag(480);
  expect((await read())[0].taken).toBe(true);
});

test('si no se pone ninguna después, vale la última de antes', async () => {
  const game = new FakeGame();
  game.flag(402);
  expect(await gift({ functions: { talk: [setFlag(400), setFlag(402), call('give', TM, 5, 1)] }, scripts: { 3: 'talk' } }, undefined, { game })).toMatchObject([
    { item: TM, count: 5, taken: true },
  ]);
});

test('el que lo da también lo apunta: la marca que recibe', async () => {
  const game = new FakeGame();
  game.flag(417);
  expect(await gift({ functions: { talk: [call('giveOnce', TM, 1, 417, 4)] }, scripts: { 3: 'talk' } }, undefined, { game })).toMatchObject([
    { item: TM, count: 1, taken: true },
  ]);
});

test('una megapiedra brilla en el suelo: no la regala nadie, y su segundo dato no es la cantidad', async () => {
  expect(
    await gift({ functions: { shine: [call('giveOnce', STONE_X, 1022, 311)] }, scripts: { 3: 'shine' } }, [{ model: 0x2042, script: 3, x: 16, y: 17 }]),
  ).toEqual([{ kind: 'ball', item: STONE_X, count: 1, taken: false, x: 16, y: 17 }]);
});

test('no salen los que no se sabe si ya se tienen: sin marca, con una de cada día, con una que esconde a alguien o con una que se borra', async () => {
  const hides = { 5: mapFile({}, [{ model: 9, flag: 607 }]) };
  for (const [name, steps] of Object.entries({
    'sin marca': [call('give', TM, 1, 1)],
    'de cada día': [setFlag(497), call('give', TM, 1, 1), setFlag(2972)],
    'de un personaje': [call('give', TM, 1, 1), setFlag(607)],
    'que se borra': [call('give', TM, 1, 1), setFlag(500), clearFlag(500)],
    'de un momento': [call('give', TM, 1, 1), setFlag(12)],
    'con un objeto que no existe': [call('give', 900, 1, 1), setFlag(500)],
  }))
    expect(await gift({ functions: { talk: steps }, scripts: { 3: 'talk' } }, undefined, { others: hides }), name).toEqual([]);
});

test('lo que cambia de un juego a otro: solo lo de este', async () => {
  const script = { functions: { talk: [ifGame(24, [call('giveOnce', STONE_X, 1022, 311)], [call('giveOnce', STONE_Y, 1022, 311)])] }, scripts: { 3: 'talk' } };
  expect((await gift(script, undefined, { code: 'EKJA' })).map((i) => i.item)).toEqual([STONE_X]);
  expect((await gift(script, undefined, { code: 'EK2A' })).map((i) => i.item)).toEqual([STONE_Y]);
});

test('el mismo por dos caminos es uno; lo da un cartel; y si no lo da nadie, no se sabe dónde', async () => {
  const twice = { functions: { talk: [call('give', TM, 1, 1), setFlag(480), call('give', TM, 1, 1), setFlag(480)] }, scripts: { 3: 'talk' } };
  expect(await open({ signs: [{ script: 3, x: 1, y: 2 }], script: twice }).read()).toEqual([{ kind: 'gift', item: TM, count: 1, taken: false, x: 1, y: 2 }]);
  expect(await gift(twice, [])).toMatchObject([{ x: null, y: null }]);
  // Los que van sobre raíles llevan otra cosa donde los demás, su casilla.
  expect(await gift(twice, [{ model: 50, script: 3, x: 52398, y: 1286 }])).toMatchObject([{ x: null, y: null }]);
});

test('mientras se leen, sin mapa y si la ROM no cuadra, lo dice', async () => {
  const { items, game } = open({});
  expect(items.here()).toEqual({ unavailable: true, reason: 'Leyendo los objetos del mapa' });
  game.modules();
  expect(items.here()).toMatchObject({ reason: 'Aún no has entrado en el mapa' });
  await expect(reason(open({ others: { 5: new Uint8Array(20) } }).items)).resolves.toBe('No se pueden leer los objetos de este mapa');
});

test('si la lectura de la ROM falla, se vuelve a intentar', async () => {
  const { items, read, rom } = open({ characters: [{ model: 0x2000, flag: 1306, script: 7000, x: 1, y: 2 }] });
  rom.broken = true;
  items.here();
  await new Promise((r) => setTimeout(r, 20));
  expect(items.here()).toMatchObject({ reason: 'Leyendo los objetos del mapa' });
  rom.broken = false;
  expect((await read()).map((i) => i.item)).toEqual([POTION]);
});

test('si lo que hay en la memoria no es la lista de los ocultos, lo dice', async () => {
  const game = new FakeGame();
  game.put(HIDDEN, new Uint8Array(14).fill(9));
  await expect(reason(open({ game }).items)).resolves.toBe('No se pueden leer los objetos de este mapa');
});
