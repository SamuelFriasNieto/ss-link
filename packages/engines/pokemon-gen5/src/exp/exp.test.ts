import { isUnavailable, type Locale } from '@ss-link/core';
import { shareFactor } from '@ss-link/family-pokemon';
import { beforeEach, describe, expect, test } from 'vitest';
import { program } from '../game';
import { fakeBattle } from '../test/fake-exp';
import { FakeMemory } from '../test/fake-memory';
import { BLOCK_SIZE, buildHooks, DATA_AT, dataOf, findSites } from './code';
import { GameExp } from './exp';
import { texts } from '../texts';

const battle = fakeBattle();
const code = findSites(battle)!;
const FREE_TO = 0x023e0000;
/** Delante de lo de `GameCaller` y de lo del mapa (`room.ts`). */
const BLOCK = (FREE_TO - 0x100 - 0x80 - BLOCK_SIZE) & ~0xf;

let fake: FakeMemory;
let badges: number | null;
const nextFrame = () => fake.w32(0x023ffc3c, fake.u32(0x023ffc3c) + 1); // los refrescos que cuenta la consola
const loadBattle = () => fake.put(battle.base, battle.code);
const hooked = () => code.sites.every((s, i) => fake.bytes(s.at, 4).join() === buildHooks(code, BLOCK).sites[i].bytes.join());
const pristine = () => code.sites.every((s) => fake.bytes(s.at, 4).join() === s.game.join());
const data = () => fake.bytes(BLOCK + DATA_AT, 8);

const open = async (battleCode: () => Promise<typeof battle | null> = async () => battle, locale: Locale = 'es') => {
  const exp = new GameExp({ texts: texts[locale], memory: fake.memory, region: 'main', battleCode, badges: () => badges });
  for (let i = 0; i < 4; i++) await Promise.resolve();
  return exp;
};

beforeEach(() => {
  fake = new FakeMemory();
  badges = 0;
  fake.w32(program.map.freeFrom, 0x023c0100);
  fake.w32(program.map.freeTo, FREE_TO);
});

test('si no se sabe dónde están las medallas en esta versión, el tope lo dice; el reparto, que no las usa, va', async () => {
  const exp = new GameExp({ texts: texts.es, memory: fake.memory, region: 'main', battleCode: async () => battle, badges: () => null, unknown: () => true });
  for (let i = 0; i < 4; i++) await Promise.resolve();
  expect(exp.apply(0)).toEqual({ unavailable: true, reason: texts.es.cannotRead });
  expect(exp.share(50)).toBe(true);
});

test('el reparto y el tope comparten el código, cada uno con su dato', async () => {
  const exp = await open();
  exp.share(50);
  expect(exp.apply(-4)).toEqual({ leader: 'Millo, Zeo o Maíz', level: 14, limit: 10 });
  expect(fake.writes).toBe(0);
  loadBattle();
  exp.apply(-4);
  exp.share(50);
  expect(pristine()).toBe(true); // el juego puede estar aún descomprimiéndolo
  nextFrame();
  exp.apply(-4);
  exp.share(50);
  expect(hooked()).toBe(true);
  expect(data()).toEqual(dataOf(50, 10));
  expect(fake.codeWrites).toBe(0); // el combate se acaba de cargar: sin pausa
  const { writes } = fake;
  for (let i = 0; i < 100; i++) {
    nextFrame();
    exp.apply(-4);
    exp.share(50);
  }
  expect(fake.writes).toBe(writes);
});

test('apagar uno no apaga el otro, y apagados los dos el código no hace nada', async () => {
  const exp = await open();
  exp.share(100);
  loadBattle();
  exp.apply(0);
  nextFrame();
  exp.share(100);
  expect(data()).toEqual(dataOf(100, 14));
  exp.share(0);
  expect(data()).toEqual(dataOf(0, 14));
  exp.apply(null);
  expect(data()).toEqual(dataOf(0, null));
});

test('apagados desde el principio, no se toca el juego', async () => {
  const exp = await open();
  loadBattle();
  for (let i = 0; i < 100; i++) {
    exp.apply(null);
    expect(exp.share(0)).toBe(true);
  }
  expect(fake.writes + fake.codeWrites).toBe(0);
});

test('un estado guardado con las opciones puestas obedece a las de ahora', async () => {
  const other = await open();
  loadBattle();
  other.share(100);
  nextFrame();
  other.apply(0);
  expect(hooked()).toBe(true);
  const exp = await open();
  exp.apply(null);
  exp.share(0);
  expect(data()).toEqual(dataOf(0, null));
});

test('el tope sigue a las medallas, y sin partida no se aplica', async () => {
  const exp = await open();
  const cap = (bits: number | null) => {
    badges = bits;
    return exp.apply(0);
  };
  expect([0, 1, 3, 7, 15, 31, 63, 127, 255].map((bits) => (cap(bits) as { limit: number }).limit)).toEqual([14, 20, 23, 27, 31, 35, 39, 43, 54]);
  expect(cap(255)).toMatchObject({ leader: 'Ghechis' });
  expect(cap(null)).toMatchObject({ limit: null });
});

test('el siguiente líder, en el idioma de la sesión (ADR 0075)', async () => {
  const exp = await open(undefined, 'en');
  expect(exp.apply(0)).toMatchObject({ leader: 'Cilan, Chili or Cress' });
  badges = 255;
  expect(exp.apply(0)).toMatchObject({ leader: 'Ghetsis' });
});

describe('en un combate en pareja', () => {
  const SITE = 0x021c525c;
  const hook = { site: { at: SITE, game: Uint8Array.of(0, 0, 0, 0) }, jump: { address: SITE, bytes: Uint8Array.of(1, 2, 3, 4) } };

  test('pone su salto con los del reparto aunque no se pida nada, y al acabar todo sigue como en el juego', async () => {
    const exp = await open();
    loadBattle();
    exp.inPair(hook);
    nextFrame();
    exp.inPair(hook);
    expect(hooked()).toBe(true);
    expect([...fake.bytes(SITE, 4)]).toEqual([1, 2, 3, 4]);
    expect(data()).toEqual(dataOf(0, null));
    exp.inPair(null);
    loadBattle(); // el siguiente combate carga su código otra vez
    nextFrame();
    exp.share(0);
    expect(pristine()).toBe(true);
    expect([...fake.bytes(SITE, 4)]).toEqual([0, 0, 0, 0]);
  });

  test('dice al otro el reparto y el tope de esta partida', async () => {
    const exp = await open();
    exp.share(50);
    exp.apply(-4);
    expect(exp.mine()).toEqual({ share: shareFactor(50), cap: 10 });
    expect(exp.dataAt()).toBe(BLOCK + DATA_AT);
    expect(exp.missing()).toBe(false);
  });
});

describe('donde no se puede', () => {
  test.each([
    ['no está el código del combate', async () => null],
    ['el código es otro', async () => ({ base: battle.base, code: new Uint8Array(64) })],
    ['la ROM no se puede leer', async () => Promise.reject(new Error('disco'))],
  ])('%s: lo dicen los dos y no se toca nada', async (_what, battleCode) => {
    const exp = await open(battleCode);
    loadBattle();
    expect(isUnavailable(exp.share(50))).toBe(true);
    expect(isUnavailable(exp.apply(0))).toBe(true);
    expect(pristine()).toBe(true);
  });

  test('si en su sitio hay algo que no es nuestro, no lo pisa', async () => {
    fake.put(BLOCK + 20, [1]);
    const exp = await open();
    loadBattle();
    expect(isUnavailable(exp.share(50))).toBe(true);
    expect(isUnavailable(exp.apply(0))).toBe(true);
    expect(pristine()).toBe(true);
  });
});
