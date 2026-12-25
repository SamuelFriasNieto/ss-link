import { isUnavailable } from '@ss-link/core';
import { REPEL, type Repel } from '@ss-link/family-pokemon';
import { narcFile } from '@ss-link/system-nds/testing';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { playOn, zoneTable } from './test/fake-game';
import { FakeMap } from './test/fake-map';
import { fakeRom } from './test/fake-rom';
import { program } from './game';
import { loadVersions } from './versions';

const BASE = 0x02000000;
const [CONTROL, SAVE] = [0x0221b598, 0x0221bb6c];
const STEPS = SAVE + 0x21b31;
const [ROUTE, SEASONAL] = [317, 113];

/** Las siete tasas y, detrás, los huecos: aquí basta con que cada tabla tenga los suyos. */
const table = (rates: number[], slots: number) => Uint8Array.from({ length: 0xe8 }, (_, i) => (i < 7 ? rates[i] : i === 7 ? 0 : slots));
const RATES = [8, 7, 6, 5, 4, 3, 2];
const [GRASS, SPRING, WINTER] = [table(RATES, 1), table([9, 0, 0, 0, 0, 0, 0], 2), table([1, 0, 0, 0, 0, 0, 0], 3)];
const ROM_FILE = fakeRom({
  'a/0/1/2': narcFile([zoneTable({ [ROUTE]: { wild: 0 }, [SEASONAL]: { wild: 1 } })]),
  'a/1/2/6': narcFile([GRASS, new Uint8Array(Buffer.concat([SPRING, SPRING, SPRING, WINTER]))]),
}).reader;

let game: FakeMap;
let repel: Repel;
const at = () => game.r(game.r(loadVersions()[0].gamePointer) + program.data) + 0x810 - BASE;
/** El juego carga la tabla de un mapa: el octavo byte dice que la hay. */
const load = (bytes: Uint8Array) => {
  game.raw.set(bytes, at());
  game.raw[at() + 7] |= 0x80;
};
const rates = () => [...game.raw.slice(at(), at() + 7)];
const steps = () => game.raw[STEPS - BASE];
const start = (rom: typeof ROM_FILE | null = ROM_FILE) => {
  const found = playOn(game.memory, rom).get(REPEL);
  if (isUnavailable(found)) throw new Error('no está');
  repel = found;
};

beforeEach(() => {
  game = new FakeMap();
  game.enter(ROUTE, 787, 725);
  game.w(loadVersions()[0].savePointer, CONTROL);
  game.w(CONTROL + 0x98, SAVE);
  load(GRASS);
  start();
});

describe('todos', () => {
  test('no sale nadie al andar ni al hacer Surf, tampoco de lo que se mueve; la pesca sigue', () => {
    expect(repel.apply('all')).toBe(true);
    expect(rates()).toEqual([0, 0, 0, 0, 0, 3, 2]);
    expect(steps()).toBe(0);
    repel.apply('off');
    expect(rates()).toEqual(RATES);
  });

  test('las de un estado guardado con él puesto salen de la ROM, las de su estación', async () => {
    game.enter(SEASONAL, 10, 10);
    load(table([0, 0, 0, 0, 0, 0, 0], 3));
    repel.apply('off');
    await vi.waitFor(() => {
      repel.apply('off');
      expect(rates()[0]).toBe(1);
    });
  });

  test('sin tabla cargada no toca nada', () => {
    game.raw[at() + 7] = 0;
    repel.apply('all');
    expect(rates()).toEqual(RATES);
  });

  test('sin la ROM, las devuelve si las quitó en esta sesión', () => {
    start(null);
    repel.apply('all');
    expect(rates()[0]).toBe(0);
    repel.apply('off');
    expect(rates()).toEqual(RATES);
  });
});

describe('solo débiles', () => {
  test('mantiene dos pasos de Repelente en la partida, solo con el mapa libre', () => {
    game.event(true);
    repel.apply('weak');
    expect(steps()).toBe(0);
    game.event(false);
    repel.apply('weak');
    expect(steps()).toBe(2);
    expect(rates()).toEqual(RATES);
    repel.apply('off');
    expect(steps()).toBe(0);
  });

  test('sin la partida a mano no escribe', () => {
    game.w(CONTROL + 0x98, 0);
    expect(repel.apply('weak')).toBe(true);
    expect(steps()).toBe(0);
  });
});

test('sin mapa en marcha no toca nada', () => {
  game.leave();
  expect(repel.apply('all')).toBe(true);
  expect(rates()).toEqual(RATES);
});
