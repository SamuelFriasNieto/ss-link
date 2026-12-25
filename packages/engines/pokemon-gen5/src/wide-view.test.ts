import { beforeEach, expect, test } from 'vitest';
import { FakeMemory } from './test/fake-memory';
import { loadVersions } from './versions';
import { wideView } from './wide-view';

const WIDE = 16 / 9;
const NATIVE = 0x1555;
const SYSTEM = 0x0224f70c;
const FIELD = 0x02260000;
const CAMERA = 0x02270000;
const ASPECT = CAMERA + 0x0c;
const version = loadVersions()[0];

let game: FakeMemory;
const view = () => wideView(game.memory, 'main', version);

beforeEach(() => {
  game = new FakeMemory();
  game.w32(version.gamePointer, SYSTEM);
  game.w32(SYSTEM + 0x20, FIELD);
  game.w32(FIELD + 0xa4, CAMERA);
  // Una cámara en perspectiva, con el seno y el coseno de su ángulo y la proporción de siempre.
  [0, 0x2bf, 0xfc4, NATIVE, 0x1000, 0x400000].forEach((v, i) => game.w32(CAMERA + i * 4, v));
});

test('en el mapa ensancha la cámara, sin tocar código', () => {
  expect(view().apply(WIDE)).toBe(WIDE);
  expect(game.u32(ASPECT) / 0x1000).toBeCloseTo(WIDE, 3);
  expect([game.writes, game.codeWrites]).toEqual([1, 0]);
});

test('una vez puesta, no se vuelve a escribir, y se cambia de una proporción a otra', () => {
  const wide = view();
  wide.apply(WIDE);
  expect(wide.apply(WIDE)).toBe(WIDE);
  expect(game.writes).toBe(1);
  expect(wide.apply(1.6)).toBe(1.6);
  expect(game.u32(ASPECT) / 0x1000).toBeCloseTo(1.6, 3);
});

test('al quitarla, o al cargar un estado que la llevaba, vuelve a como la pone el juego', () => {
  view().apply(WIDE);
  expect(view().apply(null)).toBeNull();
  expect(game.u32(ASPECT)).toBe(NATIVE);
});

test('sin pedirla no se escribe nada', () => {
  expect(view().apply(null)).toBeNull();
  expect(game.writes).toBe(0);
});

test('fuera del mapa (el título, un combate, un menú) la imagen es la de siempre; al volver, se ensancha', () => {
  const wide = view();
  game.w32(SYSTEM + 0x20, 0);
  expect(wide.apply(WIDE)).toBeNull();
  game.w32(version.gamePointer, 0);
  expect(wide.apply(WIDE)).toBeNull();
  expect(game.writes).toBe(0);
  game.w32(version.gamePointer, SYSTEM);
  game.w32(SYSTEM + 0x20, FIELD);
  expect(wide.apply(WIDE)).toBe(WIDE);
});

test.each<[string, number, number]>([
  ['no está en perspectiva', 0, 1],
  ['tiene un ángulo imposible', 4, 0x1000],
  ['tiene una proporción que no es del juego ni de la app', 12, 0x1200],
  ['tiene otra más ancha que ninguna', 12, 0x2001],
])('si la cámara %s, no se toca', (_, at, value) => {
  game.w32(CAMERA + at, value);
  expect(view().apply(WIDE)).toBeNull();
  expect(game.writes).toBe(0);
});

test('un puntero que sale de la memoria tampoco', () => {
  game.w32(FIELD + 0xa4, 0x05000000);
  expect(view().apply(WIDE)).toBeNull();
});
