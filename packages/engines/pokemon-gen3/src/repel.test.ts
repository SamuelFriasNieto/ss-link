import { isUnavailable } from '@ss-link/core';
import { REPEL, type Repel } from '@ss-link/family-pokemon';
import { beforeEach, describe, expect, test } from 'vitest';
import { BLOCK1, sessionOf } from './test/fake-game';
import { FakeMap } from './test/fake-map';

const STEPS = 0x13de;
let game: FakeMap;
let repel: Repel;
const byte = (address: number) => game.memory.read('main', { address, length: 1 })!.u8(address);
const off = () => byte(game.version.wildDisabled);
const steps = () => byte(BLOCK1 + STEPS);

beforeEach(() => {
  game = new FakeMap();
  const found = sessionOf(game).ctx.capabilities.get(REPEL);
  if (isUnavailable(found)) throw new Error(found.reason);
  repel = found;
});

describe('todos', () => {
  test('el juego deja de buscar salvajes hasta que se apaga, sin tocar la partida', () => {
    expect(repel.apply('all')).toBe(true);
    expect([off(), steps()]).toEqual([1, 0]);
    repel.apply('off');
    expect(off()).toBe(0);
  });

  test('también con un menú abierto, y con «débiles» vuelven a salir', () => {
    game.set(game.version.controlsLocked, [1]);
    repel.apply('all');
    expect(off()).toBe(1);
    repel.apply('weak');
    expect(off()).toBe(0);
  });

  test('apagado, los devuelve si los había quitado un estado guardado de otra sesión', () => {
    game.set(game.version.wildDisabled, [1]);
    repel.apply('off');
    expect(off()).toBe(0);
  });
});

describe('solo débiles', () => {
  test('mantiene dos pasos de Repelente en la partida, solo con el mapa libre', () => {
    game.set(game.version.controlsLocked, [1]);
    repel.apply('weak');
    expect(steps()).toBe(0);
    game.set(game.version.controlsLocked, [0]);
    repel.apply('weak');
    expect([off(), steps()]).toEqual([0, 2]);
    game.saved(STEPS, [1]);
    repel.apply('weak');
    expect(steps()).toBe(2);
    repel.apply('off');
    expect(steps()).toBe(0);
  });

  test('un Repelente del jugador se gasta antes, y no se le quita', () => {
    game.saved(STEPS, [100]);
    repel.apply('weak');
    expect(steps()).toBe(100);
    repel.apply('off');
    expect(steps()).toBe(100);
  });

  test('mientras el juego cambia la partida de sitio no escribe', () => {
    game.vblank(false);
    expect(repel.apply('weak')).toBe(true);
    expect(steps()).toBe(0);
  });
});

test('sin mapa en marcha no toca nada', () => {
  game.word(game.version.main + 4, 0x0803_0001);
  expect(repel.apply('all')).toBe(true);
  repel.apply('weak');
  expect([off(), steps()]).toEqual([0, 0]);
});
