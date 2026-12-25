import { describe, expect, test } from 'vitest';
import { dataFor, game as hgss } from '../game';
import { FakeGame, FREE } from '../test/fake-game';
import { GameCaller } from '@ss-link/system-nds';

const CREATE = 0x0205e294;
const REMOVE = 0x0205e400;
const MANAGER = 0x022a1000;
const NOCLIP = 1 << 18;

const start = () => {
  const game = new FakeGame();
  game.enterMap(33, 654, 408);
  const caller = new GameCaller(game.memory, 'main', hgss);
  const task = () => game.r(game.player.at + 0xb0);
  const create = (tag = { id: 232, flags: NOCLIP }) => caller.start(task(), { func: CREATE, args: [MANAGER, 652, 407, 1, 97, 0, 33], tag });
  return { game, caller, task, create };
};

describe('GameCaller: pedirle al juego que ejecute una de sus funciones', () => {
  test('crea un personaje con los siete datos que se le pasan, ya marcado como nuestro', () => {
    const { game, caller, create } = start();
    expect(create()).toBe(true);
    expect(caller.running()).toBe(true);
    expect(game.friends).toEqual([]); // hasta que el juego no avanza, no pasa nada
    game.tick();
    expect(caller.running()).toBe(false);
    expect(game.friends).toMatchObject([{ id: 232, map: 33, sprite: 97, x: 652, z: 407, facing: 1 }]);
    expect(game.friends[0].flags & NOCLIP).toBe(NOCLIP);
  });

  test('se ejecuta una sola vez y la tarea del juego queda como estaba', () => {
    const { game, task, create } = start();
    const before = game.r(task() + 20);
    create();
    expect(game.r(task() + 20)).not.toBe(before);
    game.tick(5);
    expect(game.r(task() + 20)).toBe(before);
    expect(game.friends).toHaveLength(1);
  });

  test('ese fotograma el personaje del jugador también avanza: su tarea no se pierde', () => {
    const { game, create } = start();
    const p = game.player.at;
    game.w(p + 0xa4, 12 + 2); // un paso a la izquierda
    game.w(p, (game.r(p) | 16) & ~32);
    create();
    game.tick();
    expect(game.player.x).toBe(653);
  });

  test('una llamada cada vez: con una a medias, la otra no empieza ni la estropea', () => {
    const { game, create } = start();
    create();
    expect(create({ id: 233, flags: 0 })).toBe(false);
    game.tick();
    expect(game.friends.map((f) => f.id)).toEqual([232]);
    expect(create({ id: 233, flags: 0 })).toBe(true);
    game.tick();
    expect(game.friends.map((f) => f.id)).toEqual([232, 233]);
  });

  test('mientras el juego aún la está ejecutando sigue pendiente, y otra no cambia lo que se le ha pedido', () => {
    const { game, caller, task, create } = start();
    const seen: unknown[] = [];
    game.whileCreating = () => {
      seen.push(caller.running(), caller.result(), create({ id: 233, flags: 0 }));
      // Tampoco quien no sabe de esa llamada: otro GameCaller, o el mismo tras cargar un estado.
      seen.push(new GameCaller(game.memory, 'main', hgss).start(task(), { func: REMOVE, args: [0] }));
    };
    create();
    game.tick();
    expect(seen).toEqual([true, null, false, false]);
    expect(caller.running()).toBe(false);
    expect(game.friends.map((f) => f.id)).toEqual([232]);
  });

  test('con el código aún enganchado, otro GameCaller tampoco lo engancha dos veces (el juego se colgaría)', () => {
    const { game, task, create } = start();
    create(); // p. ej. un estado guardado justo en este momento y cargado después
    const other = new GameCaller(game.memory, 'main', hgss);
    expect(other.start(task(), { func: CREATE, args: [MANAGER, 1, 1, 1, 0, 0, 33], tag: { id: 234, flags: 0 } })).toBe(false);
    game.tick(3);
    expect(game.friends.map((f) => f.id)).toEqual([232]);
  });

  test('si el mapa se deshace antes de ejecutarla, se da por perdida y se puede pedir otra', () => {
    const { game, caller, create } = start();
    create();
    game.enterMap(70, 4, 8, 97); // las tareas de antes ya no existen
    game.tick();
    expect(caller.running()).toBe(false);
    expect(game.friends).toEqual([]);
    expect(create()).toBe(true);
  });

  test('con una condición que ya no se cumple, no llama', () => {
    const { game, caller, task, create } = start();
    create();
    game.tick();
    const friend = game.friends[0].at;
    const remove = () => caller.start(task(), { func: REMOVE, args: [friend], onlyIf: { address: friend + 8, value: 232 } });
    remove();
    game.w(friend + 8, 5); // en ese hueco hay ahora otro personaje
    game.tick();
    expect(caller.running()).toBe(false);
    expect(game.objects().map((o) => o.id)).toContain(5);
    game.w(friend + 8, 232);
    remove();
    game.tick();
    expect(game.friends).toEqual([]);
  });

  test('si el juego no puede crear el personaje, no pasa nada', () => {
    const { game, caller, create } = start();
    game.roomForMore = false;
    create();
    game.tick();
    expect(caller.running()).toBe(false);
    expect(game.friends).toEqual([]);
  });

  test('solo escribe en la memoria que el juego declara libre, y en el enganche', () => {
    const { game, task, create } = start();
    const before = game.ram.slice();
    create();
    const touched = [...game.ram.keys()].filter((i) => game.ram[i] !== before[i]).map((i) => 0x02000000 + i);
    const outside = touched.filter((a) => a < FREE.from || a >= FREE.to);
    expect(outside.every((a) => a >= task() + 20 && a < task() + 24)).toBe(true);
  });

  test.each([
    ['el juego no deja memoria libre', (g: FakeGame) => g.w(0x023ffda0, FREE.to - 16)],
    ['lo que dice no tiene sentido', (g: FakeGame) => g.w(0x023ffdc4, 0x03000000)],
    ['esa memoria está usada', (g: FakeGame) => g.w(FREE.to - 8, 7)],
  ])('si %s, no escribe nada', (_why, change) => {
    const { game, create } = start();
    change(game);
    const before = game.ram.slice();
    expect(create()).toBe(false);
    expect(game.ram).toEqual(before);
  });

  test('si ahí hay una versión anterior de nuestro código (un estado guardado), la cambia', () => {
    const { game, caller, create } = start();
    create();
    game.tick();
    const code = game.ram.subarray(FREE.to - 0x100 - 0x02000000, FREE.to - 0x02000000);
    code.fill(0xff, 8, 64); // la marca se queda; el código, no
    expect(create({ id: 235, flags: 0 })).toBe(true);
    game.tick();
    expect(caller.running()).toBe(false);
    expect(game.friends.map((f) => f.id)).toContain(235);
  });

  test('el código de otra versión, si está enganchado, no se cambia: primero tiene que acabar', () => {
    const { game, task, create } = start();
    create();
    const at = FREE.to - 0x100 - 0x02000000;
    game.ram.fill(0xff, at + 8, at + 12);
    const before = game.ram.slice();
    const other = new GameCaller(game.memory, 'main', hgss);
    expect(other.start(task(), { func: CREATE, args: [MANAGER, 1, 1, 1, 0, 0, 33] })).toBe(false);
    expect(game.ram).toEqual(before);
  });

  test('una tarea enganchada a cualquier punto de nuestro bloque (otra versión del código) no se toca', () => {
    const { game, task, create } = start();
    create();
    game.tick();
    game.w(task() + 20, (FREE.to - 0x100 + 0x10) | 1);
    const before = game.ram.slice();
    expect(create({ id: 236, flags: 0 })).toBe(false);
    expect(game.ram).toEqual(before);
  });

  test('una tarea que no tiene forma de tarea no se toca', () => {
    const { game, caller } = start();
    const call = { func: CREATE, args: [MANAGER, 1, 1, 1, 0, 0, 33] };
    const before = game.ram.slice();
    expect(caller.start(0, call)).toBe(false);
    expect(caller.start(0x02300000, call)).toBe(false); // a cero: no apunta a ninguna función
    expect(game.ram).toEqual(before);
  });

  test('devuelve lo que ha contestado la función, cuando ya se ha hecho', () => {
    const { game, caller, task, create } = start();
    expect(caller.result()).toBeNull(); // aún no se ha pedido nada
    create();
    expect(caller.result()).toBeNull(); // pedida, pero el juego no ha avanzado
    game.tick();
    expect(caller.result()).toBe(game.friends[0].at);
    // La siguiente no llega a llamarse: su condición no se cumple.
    caller.start(task(), { func: REMOVE, args: [0], onlyIf: { address: game.friends[0].at + 8, value: 5 } });
    expect(caller.result()).toBeNull();
    game.tick();
    expect(caller.result()).toBe(0); // no queda el resultado de la llamada anterior
  });

  test('si el juego deshace la tarea sin ejecutarla, no hay resultado', () => {
    const { game, caller, create } = start();
    create();
    game.enterMap(70, 4, 8, 97);
    game.tick();
    expect(caller.result()).toBe(0);
  });

  test('el código va donde dicen los datos de su programa', () => {
    const { game, task } = start();
    const data = { freeFrom: 0x02300000, freeTo: 0x02300004, ram: hgss.ram };
    game.w(data.freeFrom, 0x02301000);
    game.w(data.freeTo, 0x02302000);
    const caller = new GameCaller(game.memory, 'main', data);
    expect(caller.start(task(), { func: CREATE, args: [MANAGER, 652, 407, 1, 97, 0, 33], tag: { id: 232, flags: 0 } })).toBe(true);
    expect(game.r(task() + 20)).toBe(0x02302000 - 0x100 + 4 + 1);
    game.tick();
    expect(game.friends).toHaveLength(1);
  });

  test('Platino trae los datos de su memoria libre', () => {
    const { freeFrom, freeTo, ram } = dataFor('platinum');
    expect({ freeFrom, freeTo, ram }).toEqual({ freeFrom: 0x023ffda0, freeTo: 0x023ffdc4, ram: { from: 0x02000000, to: 0x023e0000 } });
  });
});
