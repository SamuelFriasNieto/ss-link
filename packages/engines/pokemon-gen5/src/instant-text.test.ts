import { isUnavailable } from '@ss-link/core';
import type { Overlay } from '@ss-link/system-nds';
import { beforeEach, expect, test } from 'vitest';
import { findText, GameInstantText } from './instant-text';
import { FakeMemory } from './test/fake-memory';
import { texts } from './texts';

const BASE = 0x02004000;
const COUNT_AT = 0x100;
const WAIT_AT = 0x1c6;
/** Los dos trozos de la tarea del texto, con sus saltos a otras funciones en cualquier sitio. */
const COUNT = [0x0708, 0x0fc0, 0xd001, 0x7f6c, 0xe000, 0x7eec, 0x1c28, 0x3022];
const WAIT = [0x0700, 0x0fc0, 0xd001, 0x7f28, 0xe000, 0x7ea8, 0x77a8, 0x68a8, 0xf028, 0xe932, 0x6a69, 0x2900];
/** Dónde está cada orden que se cambia, y con qué. */
const FAST_COUNT = BASE + COUNT_AT + 6;
const NORMAL_COUNT = BASE + COUNT_AT + 10;
const LETTER_WAIT = BASE + WAIT_AT + 12;
const ALL = [0xff, 0x24]; // movs r4, #255
const NOTHING = [0xc0, 0x46]; // nop

function arm9(...pieces: [number, number[]][]): Overlay {
  const code = new Uint8Array(0x400);
  for (const [at, halves] of pieces) code.set(new Uint8Array(Uint16Array.from(halves).buffer), at);
  return { base: BASE, code };
}
const rom = arm9([COUNT_AT, COUNT], [WAIT_AT, WAIT]);

let game: FakeMemory;
beforeEach(() => {
  game = new FakeMemory();
  game.put(rom.base, rom.code);
});
const open = async (code: () => Promise<Overlay | null> = async () => rom) => {
  const text = new GameInstantText({ texts: texts.es, memory: game.memory, region: 'main', code });
  text.apply(false);
  for (let i = 0; i < 4; i++) await Promise.resolve();
  return text;
};
const now = () => game.bytes(rom.base, rom.code.length);
const instant = () => [FAST_COUNT, NORMAL_COUNT, LETTER_WAIT].map((a) => [...game.bytes(a, 2)]);

test('encendido, en cada fotograma se pintan todas las letras y ninguna deja espera; no se toca nada más', async () => {
  const text = await open();
  expect(text.apply(true)).toBe(true);
  expect(instant()).toEqual([ALL, ALL, NOTHING]);
  const changed = [...now().keys()].filter((i) => now()[i] !== rom.code[i]).map((i) => (rom.base + i) & ~1);
  expect(new Set(changed)).toEqual(new Set([FAST_COUNT, NORMAL_COUNT, LETTER_WAIT]));
});

test('una vez puesto no se vuelve a escribir: cada vez es una pausa', async () => {
  const text = await open();
  for (let i = 0; i < 100; i++) text.apply(true);
  expect(game.codeWrites).toBe(1);
  expect(game.writes).toBe(0); // siempre como código, que el juego ya lo ha ejecutado
});

test('apagado no toca nada, y al apagarlo queda el código del juego', async () => {
  const text = await open();
  for (let i = 0; i < 10; i++) expect(text.apply(false)).toBe(true);
  expect(game.codeWrites).toBe(0);
  text.apply(true);
  text.apply(false);
  expect(now()).toEqual(rom.code);
});

test('un estado guardado con la opción al revés se pone al día, en los dos sentidos', async () => {
  await open().then((t) => t.apply(true));
  const withIt = now();
  const text = await open();
  text.apply(false);
  expect(now()).toEqual(rom.code);
  text.apply(true);
  game.put(rom.base, rom.code);
  text.apply(true);
  expect(now()).toEqual(withIt);
});

test('mientras el juego no haya cargado su código, espera sin escribir', async () => {
  const text = await open();
  game.put(rom.base, new Uint8Array(rom.code.length));
  expect(text.apply(true)).toBe(true);
  expect(game.codeWrites).toBe(0);
  game.put(rom.base, rom.code);
  text.apply(true);
  expect(instant()).toEqual([ALL, ALL, NOTHING]);
});

test('si el emulador no puede cambiar el código, no lo intenta en cada fotograma', async () => {
  const text = await open();
  game.canWriteCode = false;
  for (let i = 0; i < 61; i++) text.apply(true);
  expect(game.codeWrites).toBe(1);
  game.canWriteCode = true;
  for (let i = 0; i < 2; i++) text.apply(true);
  expect(instant()).toEqual([ALL, ALL, NOTHING]);
});

test.each<[string, () => Promise<Overlay | null>]>([
  ['no aparece la tarea del texto', async () => arm9([COUNT_AT, COUNT])],
  ['aparece dos veces', async () => arm9([COUNT_AT, COUNT], [0x20, COUNT], [WAIT_AT, WAIT])],
  ['los dos trozos no son de la misma función', async () => arm9([0x300, COUNT], [WAIT_AT, WAIT])],
  ['no se puede leer la ROM', async () => null],
  ['falla la lectura', async () => Promise.reject(new Error('disco'))],
])('si %s, lo dice y no toca nada', async (_, code) => {
  const text = await open(code);
  const answer = text.apply(true);
  expect(answer !== true && isUnavailable(answer)).toBe(true);
  expect(game.codeWrites).toBe(0);
});

test('en otra versión, la tarea del texto se encuentra en su sitio', () => {
  expect(findText(arm9([0x140, COUNT], [0x206, WAIT]))?.map((c) => c.address)).toEqual([BASE + 0x146, BASE + 0x14a, BASE + 0x212]);
});

test('en japonés, los dos trozos están más cerca y detrás del primero va otra cosa', () => {
  const count = [...COUNT.slice(0, 6), 0x2600, 0x2c00];
  expect(findText(arm9([COUNT_AT, count], [COUNT_AT + 0x8a, WAIT]))).toMatchObject([
    { address: FAST_COUNT },
    { address: NORMAL_COUNT },
    { address: BASE + COUNT_AT + 0x8a + 12 },
  ]);
});

test('dos trozos lejos, o al revés, no son de la misma función', () => {
  expect(findText(arm9([COUNT_AT, COUNT], [COUNT_AT + 0x200, WAIT]))).toBeNull();
  expect(findText(arm9([0x200, COUNT], [COUNT_AT, WAIT]))).toBeNull();
});
