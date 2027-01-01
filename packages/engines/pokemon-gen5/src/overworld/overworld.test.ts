import { MEMORY, PortRegistry } from '@ss-link/core';
import type { Actor } from '@ss-link/family-pokemon';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { CODE, FakeMap, FREE, MARKS } from '../test/fake-map';
import { loadVersions } from '../versions';
import { createOverworld } from './overworld';

const ROUTE1 = 317;
const NEXT_TOWN = 318;
const CITY = 28;
const HOUSE = 390;

let game: FakeMap;
let overworld: ReturnType<typeof createOverworld>;
let friends: Map<string, Actor>;
let seen: string[];

const start = () => {
  const ports = new PortRegistry();
  ports.set(MEMORY, game.memory);
  overworld = createOverworld({ ports, locale: 'es' }, loadVersions()[0], (map) => map === ROUTE1 || map === NEXT_TOWN);
};
const run = (frames: number) => {
  for (let i = 0; i < frames; i++) {
    seen = overworld.show(friends);
    game.tick();
  }
};
const ana: Actor = { world: 'unova', mapId: ROUTE1, x: 785, y: 725, outdoors: true, facing: 'down', look: 'girl', pace: 'walk' };
const put = (change: Partial<Actor> = {}, frames = 6) => {
  friends = new Map([['ana', { ...ana, ...change }]]);
  run(frames);
};

beforeEach(() => {
  vi.useFakeTimers();
  game = new FakeMap();
  game.enter(ROUTE1, 787, 725);
  friends = new Map();
  start();
});
afterEach(() => void vi.useRealTimers());

describe('self: cómo se te ve', () => {
  test('mapa, casilla, exterior, hacia dónde miras y aspecto; sin sitio exacto donde basta la casilla', () => {
    expect(overworld.self()).toEqual({ world: 'unova', mapId: ROUTE1, x: 787, y: 725, outdoors: true, facing: 'down', look: 'boy', pace: 'walk' });
  });

  test.each([
    [1, 'boy', 'walk'],
    [2, 'boy', 'bike'],
    [3, 'boy', 'surf'],
    [4, 'girl', 'walk'],
    [5, 'girl', 'bike'],
    [6, 'girl', 'surf'],
  ] as const)('con el dibujo %i: %s, %s', (sprite, look, pace) => {
    game.w16(game.player.at + 0x0c, sprite);
    expect(overworld.self()).toMatchObject({ look, pace });
  });

  test('corriendo, hasta que vuelve a andar', () => {
    game.w16(game.player.at + 0x26, 88 + 2);
    expect(overworld.self()).toMatchObject({ pace: 'run' });
    game.w16(game.player.at + 0x26, 0);
    expect(overworld.self()).toMatchObject({ pace: 'run' });
    game.w16(game.player.at + 0x26, 12);
    expect(overworld.self()).toMatchObject({ pace: 'walk' });
  });

  test('a otra altura, con ella y el centro de su casilla', () => {
    game.enter(HOUSE, 9, 7, { height: 5.5 });
    expect(overworld.self()).toMatchObject({ x: 9, y: 7, outdoors: false, exact: { x: 9 * 16 + 8, y: 7 * 16 + 8, height: 88 } });
  });

  test('en un mapa sin casillas, el sitio exacto, y la casilla en la que cae', () => {
    game.enter(CITY, 67, 60, { kind: 1 });
    game.w(game.player.at + 0x44, 66.5625 * 0x10000);
    game.locate(CITY);
    expect(overworld.self()).toMatchObject({ mapId: CITY, x: 66, y: 60, exact: { x: 1065, y: 968, height: 0 } });
  });

  test('escondido, o sin haberte visto nunca con un aspecto conocido, no se te dibuja', () => {
    game.w(game.player.at, game.r(game.player.at) | 4);
    expect(overworld.self()).toBe('hidden');
  });

  test('al llegar volando sigue escondido hasta que puede moverse: el juego lo enseña un momento con la pantalla en negro', () => {
    game.event(true);
    game.w(game.player.at, game.r(game.player.at) | 4);
    expect(overworld.self()).toBe('hidden');
    game.leave();
    expect(overworld.self()).toBe('away');
    game.enter(NEXT_TOWN, 782, 750);
    expect(overworld.self()).toBe('hidden');
    game.event(false);
    expect(overworld.self()).toMatchObject({ mapId: NEXT_TOWN });
  });

  test('al cruzar una puerta o volver de un combate se le ve en seguida', () => {
    overworld.self();
    game.leave();
    overworld.self();
    game.enter(HOUSE, 6, 10);
    game.event(true);
    expect(overworld.self()).toMatchObject({ mapId: HOUSE });
  });

  test('con un aspecto pasajero sigue con el que tenía', () => {
    game.w16(game.player.at + 0x0c, 5);
    overworld.self();
    game.w16(game.player.at + 0x0c, 77);
    expect(overworld.self()).toMatchObject({ look: 'girl', pace: 'walk' });
  });

  test('sin mapa en marcha (la bolsa, un combate, el título) está ausente', () => {
    game.leave();
    expect(overworld.self()).toBe('away');
  });

  test('si la memoria no cuadra, acaba diciendo que no se reconoce, y no se toca nada', () => {
    game.w16(game.player.at + 8, 9);
    const before = game.raw.slice();
    put();
    expect(overworld.self()).toBe('away');
    vi.advanceTimersByTime(11_000);
    expect(overworld.self()).toMatchObject({ unavailable: true });
    expect(Buffer.compare(game.raw, before)).toBe(0);
  });
});

describe('show: los amigos', () => {
  test('aparece donde está, con su dibujo, sin chocar y ya marcado para no entrar en la partida', () => {
    put({}, 1);
    expect(game.friends).toMatchObject([{ uid: 232, zone: ROUTE1, sprite: 4, x: 785, z: 725, facing: 1 }]);
    const [{ marks, more }] = game.friends;
    expect(marks & (MARKS.noCollision | MARKS.stays)).toBe(MARKS.noCollision | MARKS.stays);
    expect(more & (MARKS.unsaved | MARKS.unpaused)).toBe(MARKS.unsaved | MARKS.unpaused);
    run(1);
    expect(seen).toEqual(['ana']);
  });

  test('anda hasta donde está ahora, siendo el mismo, y acaba mirando hacia donde mira', () => {
    put();
    put({ x: 783, facing: 'up' }, 8);
    expect(game.friends).toMatchObject([{ x: 783, z: 725, facing: 0 }]);
    expect(game.created).toBe(1);
  });

  test('a más de tres casillas aparece allí; y se quita en cuanto se va', () => {
    put();
    put({ x: 770 }, 8);
    expect(game.friends).toMatchObject([{ x: 770 }]);
    friends.clear();
    run(3);
    expect(game.friends).toEqual([]);
    expect(seen).toEqual([]);
  });

  test('en la zona de al lado, si está a la vista; dentro de otra casa, no', () => {
    put({ mapId: NEXT_TOWN, y: 744 });
    expect(game.friends).toHaveLength(1);
    put({ mapId: NEXT_TOWN, y: 746 });
    expect(game.friends).toEqual([]);
    put({ mapId: HOUSE, outdoors: false });
    expect(game.friends).toEqual([]);
    put({ world: 'johto' });
    expect(game.friends).toEqual([]);
  });

  test('una casilla disparatada no llega al juego', () => {
    put({ x: 60000 });
    expect(game.friends).toEqual([]);
  });

  test('sin sitio exacto está a la altura 0, aunque tú no', () => {
    game.enter(ROUTE1, 787, 725, { height: 5.5 });
    put();
    expect(game.friends[0].position[1]).toBe(0);
  });

  test('siguen con un menú, un diálogo o guardando, y andan', () => {
    put();
    game.event(true);
    put({ x: 784 });
    expect(game.friends).toMatchObject([{ x: 784 }]);
    friends.set('luis', { ...ana, look: 'boy', x: 786 });
    run(4);
    expect(game.friends).toHaveLength(2);
  });

  test('al llegar a un mapa no aparecen hasta que el jugador puede moverse', () => {
    game.leave();
    run(1);
    game.enter(ROUTE1, 787, 725);
    game.event(true);
    put();
    expect(game.friends).toEqual([]);
    game.event(false);
    run(3);
    expect(game.friends).toHaveLength(1);
  });

  test('uno nuestro sin la marca de no guardarse se quita, y vuelve con ella', () => {
    put();
    const [{ at, more }] = game.friends;
    game.w(at + 4, more & ~MARKS.unsaved);
    run(6);
    expect(game.friends).toHaveLength(1);
    expect(game.friends[0].more & MARKS.unsaved).not.toBe(0);
    expect(game.created).toBe(2);
  });

  test('un resto de un estado se borra aunque no haya nadie; los del juego no se tocan', () => {
    game.put({ uid: 234, sprite: 4, x: 780, z: 725 });
    run(3);
    expect(game.friends).toEqual([]);
    expect(game.actors.map((a) => a.uid)).toEqual([0xff, 3]);
  });

  test('siete como mucho, y si el juego no puede, lo reintenta al segundo', () => {
    game.roomForMore = false;
    friends = new Map(Array.from({ length: 9 }, (_, i) => [`a${i}`, { ...ana, x: 780 + i }]));
    run(30);
    expect(game.friends).toEqual([]);
    game.roomForMore = true;
    run(80);
    expect(game.friends).toHaveLength(7);
    expect(game.created).toBe(7);
  });

  test('si la memoria libre ya es de otro, no se escribe en ella', () => {
    game.w(FREE.to - 0x120, 0x1234);
    put();
    expect(game.friends).toEqual([]);
  });
});

// De esto depende no tocar un juego que no se conoce.
test.each([
  ['falta', () => game.w16(CODE.drop, 0)],
  ['está dos veces', () => game.raw.copyWithin(CODE.drop - 0x02000000 + 0x40, CODE.drop - 0x02000000, CODE.drop - 0x02000000 + 0x24)],
])('si una función del juego %s, acaba diciendo que no se reconoce, y no se toca nada', (_, spoil) => {
  spoil();
  const before = game.raw.slice();
  friends = new Map([['ana', ana]]);
  for (let i = 0; i < 12; i++) {
    overworld.self();
    expect(overworld.show(friends)).toEqual([]);
    vi.advanceTimersByTime(1000);
  }
  expect(overworld.self()).toMatchObject({ unavailable: true, reason: expect.stringContaining('no se reconoce') });
  expect(Buffer.compare(game.raw, before)).toBe(0);
});

describe('en un mapa sin casillas', () => {
  const inCity = (x: number, y: number, height = 0): Partial<Actor> => ({ mapId: CITY, outdoors: false, x: x >> 4, y: y >> 4, exact: { x, y, height } });
  beforeEach(() => {
    game.enter(CITY, 67, 60, { kind: 1 });
    game.locate(CITY);
  });

  test('se pone en su sitio exacto, a su altura', () => {
    put(inCity(1060, 965, 15));
    expect(game.friends[0].position).toEqual([1060 / 16, 15 / 16, 965 / 16]);
    expect(game.friends[0].step).toBe(0);
  });

  test('se desliza hasta donde está ahora, moviendo las piernas, y al llegar se para', () => {
    put(inCity(1060, 965));
    put({ ...inCity(1076, 965), facing: 'right' }, 4);
    const [now] = game.friends;
    expect(now.position[0]).toBeGreaterThan(1060 / 16);
    expect(now.position[0]).toBeLessThan(1076 / 16);
    expect(now).toMatchObject({ step: 3, facing: 3 });
    run(4);
    // Lo que llega por la sala va a saltos: entre uno y otro no se para.
    put({ ...inCity(1078, 965), facing: 'right' }, 3);
    expect(game.friends[0].step).toBe(3);
    put({ ...inCity(1076, 965), facing: 'right' }, 20);
    expect(game.friends[0]).toMatchObject({ step: 0, position: [1076 / 16, 0, 965 / 16] });
    expect(game.created).toBe(1);
  });

  test('sin el sitio exacto, el centro de su casilla', () => {
    put({ mapId: CITY, outdoors: false, x: 66, y: 59 });
    expect(game.friends[0].position).toEqual([66.5, 0, 59.5]);
  });
});

describe('con Surf', () => {
  test('sentado y con su Pokémon debajo, uno solo, y cada uno dibujado en su sitio', () => {
    friends = new Map([
      ['ana', { ...ana, pace: 'surf' }],
      ['luis', { ...ana, x: 783, look: 'boy', pace: 'surf' }],
    ]);
    run(12);
    expect(game.friends.map((f) => f.sprite)).toEqual([6, 3]);
    expect(game.mounts).toEqual(game.friends.map((f) => f.at));
    expect(game.drawn).toHaveLength(2);
    expect(game.drawn.every((d) => d.placed)).toBe(true);
  });

  test('al bajar va a pie, sin él', () => {
    put({ pace: 'surf' }, 8);
    put({}, 8);
    expect(game.friends.map((f) => f.sprite)).toEqual([4]);
    expect(game.mounts).toEqual([]);
  });

  test('si vuelve al agua en seguida, lo tiene otra vez sin esperar', () => {
    put({ pace: 'surf' }, 8);
    put({}, 8);
    expect(game.mounts).toEqual([]);
    put({ pace: 'surf' }, 8);
    expect(game.mounts).toEqual([game.friends[0].at]);
  });

  test('al irse, se va con él; y con un estado que lo traía puesto no se le pone otro', () => {
    put({ pace: 'surf' }, 8);
    start();
    put({ pace: 'surf' }, 8);
    expect(game.mounts).toHaveLength(1);
    friends.clear();
    run(8);
    expect(game.friends).toEqual([]);
    expect(game.mounts).toEqual([]);
  });

  test('el del propio jugador no se toca, pero se dibuja también en su sitio', () => {
    game.w16(game.player.at + 0x0c, 3);
    game.mount();
    put({ pace: 'surf' }, 8);
    expect(game.drawn).toHaveLength(2);
    expect(game.drawn.every((d) => d.placed)).toBe(true);
    friends.clear();
    run(8);
    expect(game.mounts).toEqual([game.player.at]);
  });

  test('el de un personaje del juego tampoco', () => {
    const at = game.put({ uid: 9, sprite: 3, x: 780, z: 720 });
    game.mount(at);
    run(8);
    expect(game.mounts).toEqual([at]);
  });

  test('tras la bolsa o un combate se le vuelve a poner', () => {
    put({ pace: 'surf' }, 8);
    game.leave();
    run(1);
    game.rebuildEffects();
    game.w(0x0224f70c + 0x20, 0x02300000);
    run(4);
    expect(game.mounts).toHaveLength(1);
  });
});

describe('where: dónde sale en la pantalla', () => {
  test('tú, en el centro por encima de los pies; el amigo que se ve, a tu izquierda', () => {
    put();
    const { self, friends: spots } = overworld.where();
    expect(self).toMatchObject({ screen: 0 });
    expect(self!.x).toBeCloseTo(128, 0);
    expect(self!.y).toBeLessThan(96);
    expect(spots.get('ana')!.x).toBeLessThan(128);
  });

  test('sin mapa en marcha, nadie', () => {
    game.leave();
    expect(overworld.where()).toEqual({ self: null, friends: new Map() });
  });
});
