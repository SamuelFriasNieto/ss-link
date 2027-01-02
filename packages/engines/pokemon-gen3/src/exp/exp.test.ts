import { isUnavailable } from '@ss-link/core';
import { EXP_SHARE, type ExpShare, LEVEL_CAP, type LevelCap, shareFactor } from '@ss-link/family-pokemon';
import { beforeEach, expect, test } from 'vitest';
import { sessionOf } from '../test/fake-game';
import { FakeMap } from '../test/fake-map';
import { CODE_AT, DATA_AT } from './code';

let game: FakeMap;
let share: ExpShare;
let cap: LevelCap;
const open = () => {
  const { capabilities } = sessionOf(game).ctx;
  const [a, b] = [capabilities.get(EXP_SHARE), capabilities.get(LEVEL_CAP)];
  if (isUnavailable(a) || isUnavailable(b)) throw new Error('no está');
  [share, cap] = [a, b];
};
const data = () => [game.u32(DATA_AT), game.u32(DATA_AT + 4)];
const code = () => game.u32(CODE_AT);
/** Las medallas son marcas de la partida, de la 0x867 en adelante. */
const badges = (count: number) => {
  const bits = ((1 << count) - 1) << 7;
  game.saved(0x1270 + (0x867 >> 3), [bits & 0xff, bits >> 8]);
};

beforeEach(() => {
  game = new FakeMap();
  game.word(0x0800_0000 + game.version.namedAt.experience, 0x0831_0000);
  game.word(0x0800_01bc, 0x0830_0000);
  open();
});

test('apagadas desde el principio, el juego no se toca', () => {
  expect(share.share(0)).toBe(true);
  expect(cap.apply(null)).toEqual({ leader: 'Petra', level: 15, limit: null });
  expect([code(), game.codeWrites]).toEqual([0xffff_ffff, 0]);
});

test('el código se pone una vez, y después solo cambian los datos', () => {
  expect(share.share(50)).toBe(true);
  expect(data()).toEqual([shareFactor(50), 0]);
  share.share(0);
  expect(data()).toEqual([0, 0]);
  share.share(100);
  expect([data()[0], game.codeWrites]).toEqual([1024, 1]);
  open(); // otra sesión con el juego abierto
  expect([share.share(50), game.codeWrites]).toEqual([true, 1]);
});

test('apagado, quita también lo que traiga un estado guardado', () => {
  share.share(50);
  game.word(DATA_AT + 4, 20);
  share.share(50);
  expect(data()).toEqual([shareFactor(50), 0]);
});

test('el tope va por cuántas medallas hay, y con las ocho espera el campeón', () => {
  badges(2);
  expect(cap.apply(0)).toEqual({ leader: 'Erico', level: 24, limit: 24 });
  expect(data()).toEqual([0, 24]);
  badges(8);
  expect(cap.apply(2)).toEqual({ leader: 'Plubio', level: 58, limit: 60 });
});

test('sin partida no hay tope', () => {
  game.title();
  expect(cap.apply(0)).toMatchObject({ limit: null });
  expect(data()).toEqual([0, 0]);
});

test('en otro programa, o con algo en su sitio, se dice y no se toca nada', () => {
  game.set(game.version.functions.getExp + 20, [1, 2]);
  expect(isUnavailable(share.share(50))).toBe(true);
  game = new FakeMap();
  game.word(CODE_AT + 8, 0);
  open();
  expect(isUnavailable(cap.apply(0))).toBe(true);
  expect(game.codeWrites).toBe(0);
});

test('antes del primer fotograma no hay memoria: se pone después', () => {
  game.on = false;
  expect(share.share(50)).toBe(true);
  game.on = true;
  share.share(50);
  expect(game.codeWrites).toBe(1);
});
