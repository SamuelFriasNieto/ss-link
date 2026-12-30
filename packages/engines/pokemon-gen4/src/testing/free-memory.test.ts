import { expect, test } from 'vitest';
import { game as hgss } from '../game';
import { FakeGame, FREE } from '../test/fake-game';
import { freeProbe } from './free-memory';

const start = () => {
  const game = new FakeGame();
  game.enterMap(33, 654, 408);
  return { game, probe: freeProbe(game.memory, 'main', hgss, () => game.tick()) };
};

test('dice dónde está el protagonista, si el mapa está libre, y nada si no hay mapa', () => {
  const { game, probe } = start();
  expect(probe.where()).toEqual({ map: 33, x: 654, z: 408, free: true });
  game.leaveMap();
  expect(probe.where()).toBeNull();
});

test('pide al juego una función que solo lee y compara lo que contesta con lo que debe', () => {
  const { game, probe } = start();
  expect(() => probe.ask()).toThrow('no tiene la función');
  game.w(0x02050000, 0x47706880); // ldr r0, [r0, #8]; bx lr
  expect(probe.ask()).toEqual({ answer: 255, expected: 255 });
});

test('llena toda la memoria libre, menos el sitio de GameCaller, y dice qué se ha tocado', () => {
  const { game, probe } = start();
  game.w(0x02050000, 0x47706880);
  probe.ask();
  const marks = probe.fill();
  expect(marks).toMatchObject({ from: FREE.from, to: FREE.to - 0x100 });
  expect(marks.changed()).toEqual([]);
  probe.ask(); // la llamada sigue funcionando y no toca lo demás
  expect(marks.changed()).toEqual([]);
  game.w(0x023d0000, 0); // también se nota lo que se pone a cero
  game.w(0x023d8000, 0xffffffff);
  expect(marks.changed()).toEqual([
    [0x023d0000, 0x023d0004],
    [0x023d8000, 0x023d8004],
  ]);
});
