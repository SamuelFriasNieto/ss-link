import { beforeEach, expect, test } from 'vitest';
import { instantText } from './instant-text';
import { BLOCK, FakeMap } from './test/fake-map';
import { texts } from './texts';
import { loadVersions } from './versions';

const GAME = [0xe5d40023, 0xe5d4102a];
const INSTANT = [0xe3a00000, 0xe3a010ff]; // mov r0, #0 · mov r1, #255

let game: FakeMap;
const open = (end: () => number | null | undefined = () => BLOCK) =>
  instantText({ memory: game.memory, region: 'main', version: loadVersions()[0], texts: texts.es }, end);

beforeEach(() => {
  game = new FakeMap();
});

test('encendido, salen todas las letras a la vez y ninguna deja espera; no se toca nada más', () => {
  const before = game.bytes(0x0010_0000, BLOCK - 0x0010_0000).slice();
  const text = open();
  expect(text.apply(true)).toBe(true);
  expect(game.letterCode).toEqual(INSTANT);
  game.putLetterCode(GAME);
  expect(Buffer.compare(game.bytes(0x0010_0000, before.length), before)).toBe(0);
});

test('una vez puesto no se vuelve a escribir, y al apagarlo queda el código del juego', () => {
  const text = open();
  for (let i = 0; i < 100; i++) text.apply(true);
  expect(game.codeWrites).toBe(1);
  for (let i = 0; i < 100; i++) expect(text.apply(false)).toBe(true);
  expect(game.codeWrites).toBe(2);
  expect(game.letterCode).toEqual(GAME);
});

test('un estado guardado con la opción al revés se pone al día, en los dos sentidos y también recién abierta la app', () => {
  game.putLetterCode(INSTANT);
  const text = open();
  text.apply(false);
  expect(game.letterCode).toEqual(GAME);
  text.apply(true);
  game.putLetterCode(GAME);
  text.apply(true);
  expect(game.letterCode).toEqual(INSTANT);
});

test('mientras la ROM se lee o el programa no está cargado, espera sin escribir', () => {
  const ends = [undefined, BLOCK];
  const text = open(() => ends.shift());
  expect(text.apply(true)).toBe(true);
  game.unloaded();
  expect(text.apply(true)).toBe(true);
  expect(game.codeWrites).toBe(0);
  game = new FakeMap();
  const later = open();
  later.apply(true);
  game.putLetterCode([0, 0]);
  expect(later.apply(true)).toBe(true);
  expect(game.codeWrites).toBe(1);
});

test('si el emulador no puede cambiar el código, no lo intenta en cada fotograma', () => {
  const text = open();
  game.canWriteCode = false;
  for (let i = 0; i < 61; i++) text.apply(true);
  expect(game.codeWrites).toBe(1);
  game.canWriteCode = true;
  for (let i = 0; i < 2; i++) text.apply(true);
  expect(game.letterCode).toEqual(INSTANT);
});

test('si no aparece, o la ROM no cuadra, lo dice y no toca nada', () => {
  expect(open(() => null).apply(true)).toMatchObject({ unavailable: true });
  game.w32(0x0038_f07c, 0);
  expect(open().apply(true)).toMatchObject({ unavailable: true });
  expect(game.codeWrites).toBe(0);
});
