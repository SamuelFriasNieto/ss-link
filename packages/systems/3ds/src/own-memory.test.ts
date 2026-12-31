import { MemoryView } from '@ss-link/core';
import { beforeEach, expect, test } from 'vitest';
import { ArmFinder } from './arm-finder';
import { callTo } from './arm-asm';
import { CALLER_SIZE, GameCaller } from './game-call';
import { controlMemory, OwnMemory } from './own-memory';
import { BLOCK, FakeLoop, SITE, STEP } from './test/fake-loop';

const [AT, SIZE, FUNC] = [0x0f000000, 0x3000, 0x0011751c];
const PLACE = { site: SITE, to: STEP, block: BLOCK };
let game: FakeLoop;
let asked: number[][];
let gives: boolean;
let own: OwnMemory;
beforeEach(() => {
  game = new FakeLoop();
  [asked, gives] = [[], true];
  // La función de Nintendo: dónde contesta, la dirección, otra, el tamaño y, en la pila, qué hacer y los permisos.
  game.calls.set(FUNC, (r) => {
    asked.push([r[1], r[2], r[3], game.memory.u32(r[13]), game.memory.u32(r[13] + 4)]);
    if (!gives) return 0xd86007f3;
    game.memory.w32(r[0], r[1]);
    game.memory.put(r[1], new Uint8Array(r[3]));
    return 0;
  });
  own = new OwnMemory(game.memory, 'main', PLACE, { at: AT, size: SIZE, func: FUNC });
});

test('se pide una vez a la consola, y desde entonces está', () => {
  expect(own.ready()).toBe(false);
  expect(own.ready()).toBe(false); // el juego aún no ha avanzado
  game.turn();
  expect([own.ready(), own.ready(), asked]).toEqual([true, true, [[AT, 0, SIZE, 3, 3]]]);
});

test('lo que se guarda en ella no la hace pedir otra vez, ni al abrir la app con un estado', () => {
  own.ready();
  game.turn();
  own.ready();
  game.memory.w32(AT + 0x100, 7);
  own = new OwnMemory(game.memory, 'main', PLACE, { at: AT, size: SIZE, func: FUNC });
  expect([own.ready(), asked.length]).toEqual([true, 1]);
});

test('un estado de antes la quita: se pide otra vez', () => {
  own.ready();
  game.turn();
  own.ready();
  game.memory.unmap(AT, SIZE);
  expect(own.ready()).toBe(false);
  game.turn(); // sin esperas: antes la había dado
  expect([own.ready(), asked.length]).toEqual([true, 2]);
});

test('pedirla no se confunde con lo que contesta una llamada de otro, perdida al cargar un estado', () => {
  const caller = new GameCaller(game.memory, 'main', PLACE);
  caller.start({ func: STEP, args: [] });
  game.memory.put(BLOCK, new Uint8Array(CALLER_SIZE));
  game.memory.put(SITE, callTo(SITE, STEP));
  own.ready();
  game.turn();
  expect([own.ready(), caller.running(), caller.result()]).toEqual([true, false, null]);
});

test('más pequeña, de un estado de otra versión de la app, no vale', () => {
  new OwnMemory(game.memory, 'main', PLACE, { at: AT, size: 0x1000, func: FUNC }).ready();
  game.turn();
  game.memory.w32(AT, 0x4d4f5353);
  expect(own.ready()).toBe(false);
});

test('si la consola no la da, se espera antes de volver a pedirla', () => {
  gives = false;
  for (let i = 0; i < 50; i++) expect(own.ready()).toBe((game.turn(), false));
  expect(asked).toHaveLength(1);
  gives = true;
  for (let i = 0; i < 20; i++) {
    own.ready();
    game.turn();
  }
  expect(own.ready()).toBe(true);
});

test('si ahí hay algo de otro, no se usa ni se toca', () => {
  game.memory.put(AT, new Uint8Array(SIZE));
  game.memory.w32(AT + 0x2000, 1);
  game.memory.writes = 0;
  expect([own.ready(), game.memory.writes]).toEqual([false, 0]);
});

test('solo por páginas enteras', () => {
  for (const place of [
    { at: AT + 4, size: SIZE },
    { at: AT, size: 100 },
    { at: AT, size: 0 },
  ])
    expect(() => new OwnMemory(game.memory, 'main', PLACE, { ...place, func: FUNC })).toThrow(/páginas/);
});

test('controlMemory: la función entera, como está en X e Y', () => {
  const words = Uint32Array.of(0, 0xe12fff1e, 0xe92d0011, 0xe59d0008, 0xe59d400c, 0xef000001, 0xe59d2000, 0xe5821000, 0xe28dd004, 0xe49d4004, 0xe12fff1e);
  const find = (w: Uint32Array) => controlMemory(new ArmFinder(new MemoryView({ name: 'main', base: 0x100000, size: w.byteLength }, new Uint8Array(w.buffer))));
  expect([find(words), find(words.slice(0, 9))]).toEqual([0x100008, null]);
});
