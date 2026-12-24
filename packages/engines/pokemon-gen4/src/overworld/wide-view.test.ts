import { expect, test } from 'vitest';
import { game as hgss, dataFor } from '../game';
import { FakeGame, PROJECTION } from '../test/fake-game';
import { watchField } from './field-watch';
import { createWideView } from './wide-view';

const WIDE = 16 / 9;
const NATIVE = 0x1555;
const COT = 0x70a4;

function start({ program = hgss, map = 33 }: { program?: typeof hgss; map?: number } = {}) {
  const game = new FakeGame(undefined, { program });
  game.enterMap(map, 654, 408);
  const wide = createWideView(game.memory, 'main', program, watchField(game.memory, 'main', program));
  return { game, wide };
}
/** De la matriz: lo ancho que es lo que se ve, respecto a lo alto. */
const seen = (game: FakeGame) => game.r(PROJECTION + 20) / game.r(PROJECTION);

test('en el mapa ensancha la cámara y lo que ya se está dibujando, sin tocar código', () => {
  const { game, wide } = start();
  expect(wide.apply(WIDE)).toBe(WIDE);
  expect(game.aspect / 0x1000).toBeCloseTo(WIDE, 3);
  expect(seen(game)).toBeCloseTo(WIDE, 3);
  expect(game.r(PROJECTION + 20)).toBe(COT); // a lo alto se ve lo mismo
  expect(game.r(PROJECTION + 0xf4)).toBe(0x01); // lo que el juego sacó de la matriz de antes ya no vale
  expect(game.codeWrites).toBe(0);
});

test('una vez puesta, no se vuelve a escribir', () => {
  const { game, wide } = start();
  wide.apply(WIDE);
  game.w(PROJECTION, 0x547c); // otra cosa que dibuja el juego con su propia cámara
  expect(wide.apply(WIDE)).toBe(WIDE);
  expect(game.r(PROJECTION)).toBe(0x547c);
});

test('al quitarla, o al cargar un estado que la llevaba, todo vuelve a como lo pone el juego', () => {
  const { game, wide } = start();
  wide.apply(WIDE);
  expect(wide.apply(null)).toBeNull();
  expect(game.aspect).toBe(NATIVE);
  expect(seen(game)).toBeCloseTo(4 / 3, 3);
});

test('de una proporción a otra', () => {
  const { game, wide } = start();
  wide.apply(WIDE);
  expect(wide.apply(1.6)).toBe(1.6);
  expect(seen(game)).toBeCloseTo(1.6, 3);
});

test('sin pedirla no se escribe nada', () => {
  const { game, wide } = start();
  const before = game.ram.slice();
  expect(wide.apply(null)).toBeNull();
  expect(game.ram).toEqual(before);
});

test('fuera del mapa (un combate, un menú) la imagen es la de siempre; al volver, con cámara nueva, se ensancha otra vez', () => {
  const { game, wide } = start();
  wide.apply(WIDE);
  game.leaveMap();
  expect(wide.apply(WIDE)).toBeNull();
  game.enterMap(34, 10, 10);
  game.w(PROJECTION, 0x547c);
  expect(game.aspect).toBe(NATIVE);
  expect(wide.apply(WIDE)).toBe(WIDE);
  expect(seen(game)).toBeCloseTo(WIDE, 3);
});

test('con una cámara que no es la de siempre, no se toca', () => {
  const { game, wide } = start();
  game.aspect = 0x3000;
  expect(wide.apply(WIDE)).toBeNull();
  expect(game.aspect).toBe(0x3000);
});

test('si la matriz del momento no es la de esa cámara, espera', () => {
  const { game, wide } = start();
  game.w(PROJECTION, 0x10);
  expect(wide.apply(WIDE)).toBeNull();
  expect(game.aspect).toBe(NATIVE);
  game.w(PROJECTION, 0x547c);
  expect(wide.apply(WIDE)).toBe(WIDE);
});

test('si no aparece la función de la cámara, no se toca nada', () => {
  const { game, wide } = start();
  game.eraseCameraCode();
  expect(wide.apply(WIDE)).toBeNull();
  expect(game.aspect).toBe(NATIVE);
});

test('en el Subsuelo el mapa está en la pantalla de abajo: no se ensancha', () => {
  const platinum = dataFor('platinum')! as typeof hgss;
  const { wide } = start({ program: platinum, map: platinum.undergroundMaps![0] });
  expect(wide.apply(WIDE)).toBeNull();
});
