import { isUnavailable, MEMORY, PortRegistry } from '@ss-link/core';
import type { Actor, Follower } from '@ss-link/family-pokemon';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { dataFor, game as hgss, hasMap, type MapProgram } from '../game';
import { FakeGame } from '../test/fake-game';
import { FollowerLook } from './follower-look';
import { createOverworld } from './overworld';
import { SurfMount } from './surf-mount';

const NOCLIP = 1 << 18;
const KEEP = 1 << 10;
const HIDE = 1 << 9;
const PAUSED = 1 << 6;

const ana: Actor = { world: 'johto', mapId: 33, x: 652, y: 407, outdoors: true, facing: 'down', look: 'girl', pace: 'walk' };

const start = (slots?: number, options?: ConstructorParameters<typeof FakeGame>[1], program: MapProgram = hgss) => {
  const game = new FakeGame(slots, { program, ...options });
  game.enterMap(33, 654, 408);
  const ports = new PortRegistry();
  ports.set(MEMORY, game.memory);
  const monLook = new FollowerLook({ memory: game.memory, region: 'main', fieldCode: async () => game.fieldOverlay });
  const surf = new SurfMount({ memory: game.memory, region: 'main', fieldCode: async () => game.fieldOverlay });
  const overworld = createOverworld({ locale: 'es', ports }, program, { monLook, surf });
  /** Pasan `frames` fotogramas con esos amigos en la sala. Devuelve a quién se ve al final. */
  const play = (frames: number, friends: Record<string, Actor> = {}) => {
    let seen: string[] = [];
    for (let i = 0; i < frames; i++) {
      seen = overworld.show(new Map(Object.entries(friends)));
      game.tick();
    }
    return seen;
  };
  return { game, overworld, play };
};

/** Como `start`, cuando ya se ha leído de la ROM el trozo del mapa (para los Pokémon de los amigos y el de Surf). */
const startReady = async (...args: Parameters<typeof start>) => {
  const started = start(...args);
  for (let i = 0; i < 3; i++) await Promise.resolve();
  return started;
};

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

test('un mapa oculto no anuncia al jugador ni muestra amigos de ese mapa o de un exterior contiguo', () => {
  const { game, overworld, play } = start(undefined, undefined, { ...hgss, hiddenMaps: [34] });
  expect(overworld.self()).toMatchObject({ mapId: 33 });
  expect(play(15, { ana })).toEqual(['ana']);
  expect(play(15, { ana: { ...ana, mapId: 34 } })).toEqual([]);
  game.enterMap(34, 654, 408);
  expect(overworld.self()).toBe('hidden');
  expect(play(15, { ana })).toEqual([]);
  game.enterMap(33, 654, 408);
  expect(play(15, { ana })).toEqual(['ana']);
});

describe('self: cómo te ven los demás', () => {
  test('mapa, casilla, exterior, hacia dónde miras y aspecto', () => {
    const { overworld } = start();
    expect(overworld.self()).toEqual({ world: 'johto', mapId: 33, x: 654, y: 408, outdoors: true, facing: 'down', look: 'boy', pace: 'walk' });
  });

  test('dentro de una casa no es exterior', () => {
    const { game, overworld } = start();
    game.enterMap(70, 4, 8, 97);
    expect(overworld.self()).toMatchObject({ mapId: 70, x: 4, y: 8, outdoors: false });
  });

  test.each([
    [0, 'up'],
    [1, 'down'],
    [2, 'left'],
    [3, 'right'],
  ])('mirando hacia %i', (code, facing) => {
    const { game, overworld } = start();
    game.w(game.player.at + 40, code);
    expect(overworld.self()).toMatchObject({ facing });
  });

  test('la casilla es la del personaje, que cambia al empezar el paso', () => {
    const { game, overworld } = start();
    game.w(game.player.at + 100, 655); // la que apunta la partida va un poco por detrás
    expect(overworld.self()).toMatchObject({ x: 655, y: 408 });
  });

  test('en bici, corriendo y andando; parado, sigue con el último paso', () => {
    const { game, overworld } = start();
    const order = (o: number) => game.w(game.player.at + 0xa4, o);
    order(91);
    expect(overworld.self()).toMatchObject({ pace: 'run' });
    order(255);
    expect(overworld.self()).toMatchObject({ pace: 'run' });
    order(15);
    expect(overworld.self()).toMatchObject({ pace: 'walk' });
    game.w(game.player.at + 16, 98);
    expect(overworld.self()).toMatchObject({ pace: 'bike', look: 'girl' });
  });

  test.each([
    [178, 'boy'],
    [179, 'girl'],
  ] as const)('haciendo Surf (aspecto %i), con ese paso y su aspecto (%s)', (sprite, look) => {
    const { game, overworld } = start();
    game.w(game.player.at + 16, sprite);
    expect(overworld.self()).toMatchObject({ x: 654, y: 408, look, pace: 'surf' });
  });

  test('haciendo Surf, si el juego lo esconde, no se le dibuja', () => {
    const { game, overworld } = start();
    game.w(game.player.at + 16, 178);
    game.w(game.player.at, game.player.flags | HIDE);
    expect(overworld.self()).toBe('hidden');
  });

  test('al llegar volando sigue oculto hasta que se puede mover: el juego lo enseña un momento con la pantalla en negro', () => {
    const { game, overworld } = start();
    overworld.self();
    game.w(game.player.at, game.player.flags | HIDE); // el pájaro se lo lleva
    expect(overworld.self()).toBe('hidden');
    game.leaveMap();
    expect(overworld.self()).toBe('away');
    game.enterMap(67, 564, 392);
    game.busy = true;
    expect(overworld.self()).toBe('hidden'); // los 11 fotogramas en negro
    game.w(game.player.at, game.player.flags | HIDE); // el pájaro baja con él
    expect(overworld.self()).toBe('hidden');
    game.w(game.player.at, game.player.flags & ~HIDE);
    expect(overworld.self()).toBe('hidden'); // ya en tierra, aún sin poder moverse
    game.busy = false;
    expect(overworld.self()).toMatchObject({ mapId: 67, x: 564, y: 392 });
    game.busy = true; // y después, un menú no lo esconde
    expect(overworld.self()).toMatchObject({ mapId: 67 });
  });

  test('al volver de un combate, o al cruzar una puerta sin que el juego lo esconda, se le ve en seguida', () => {
    const { game, overworld } = start();
    overworld.self();
    game.leaveMap();
    expect(overworld.self()).toBe('away');
    game.enterMap(33, 654, 408);
    game.busy = true;
    expect(overworld.self()).toMatchObject({ mapId: 33 });
  });

  test('si el juego lo esconde (Vuelo, una puerta), tampoco', () => {
    const { game, overworld } = start();
    game.w(game.player.at, game.player.flags | HIDE);
    expect(overworld.self()).toBe('hidden');
  });

  test('con un aspecto pasajero (pescar, guardar) sigue con el que tenía', () => {
    const { game, overworld } = start();
    game.w(game.player.at + 16, 97);
    overworld.self();
    game.w(game.player.at + 16, 189);
    expect(overworld.self()).toMatchObject({ look: 'girl', pace: 'walk' });
  });

  test('fuera del mapa (un combate, el título) está ausente, que no es lo mismo que no poder', () => {
    const { game, overworld } = start();
    game.leaveMap();
    expect(overworld.self()).toBe('away');
  });
});

describe('self: con tu Pokémon que sigue (ADR 0049)', () => {
  test('especie, forma, sexo, variocolor, casilla y hacia dónde mira', () => {
    const { game, overworld } = start();
    game.follow(74, { gender: 1, shiny: true, form: 2 });
    expect(overworld.self()).toMatchObject({ x: 654, y: 408, follower: { species: 74, form: 2, female: true, shiny: true, x: 654, y: 409, facing: 'down' } });
  });

  test('macho o sin sexo no es hembra', () => {
    const { game, overworld } = start();
    game.follow(81, { gender: 2 });
    expect(overworld.self()).toMatchObject({ follower: { species: 81, female: false, shiny: false } });
  });

  test('si el juego no lo tiene activo, no va', () => {
    const { game, overworld } = start();
    game.follow(74);
    game.followActive = false;
    expect(overworld.self()).not.toHaveProperty('follower');
  });

  test('escondido (en bici, haciendo Surf, en un mapa que no lo deja), tampoco', () => {
    const { game, overworld } = start();
    const mon = game.follow(74);
    game.w(mon.at, mon.flags | HIDE);
    expect(overworld.self()).not.toHaveProperty('follower');
  });

  test('si su personaje no es el 253 o no está en el mapa, tampoco', () => {
    const { game, overworld } = start();
    const mon = game.follow(74);
    game.w(mon.at + 8, 12);
    expect(overworld.self()).not.toHaveProperty('follower');
    game.w(mon.at + 8, 253);
    game.w(mon.at, 0);
    expect(overworld.self()).not.toHaveProperty('follower');
  });

  test('una especie que no existe no va', () => {
    const { game, overworld } = start();
    game.follow(0);
    expect(overworld.self()).not.toHaveProperty('follower');
  });

  test('sin Pokémon que sigue, el de siempre', () => {
    const { overworld } = start();
    expect(overworld.self()).not.toHaveProperty('follower');
  });
});

describe('where: dónde sale cada uno en la pantalla (ADR 0048)', () => {
  test('tú, encima de la cabeza, en el centro de la pantalla de arriba', () => {
    const { overworld } = start();
    const { self, friends } = overworld.where();
    expect(self?.screen).toBe(0);
    expect(self?.x).toBeCloseTo(128, 0);
    expect(self!.y).toBeLessThan(96 - 12);
    expect(self!.y).toBeGreaterThan(96 - 40);
    expect(friends.size).toBe(0);
  });

  test('un amigo que se ve, donde está; uno que no, no sale', () => {
    const { overworld, play } = start();
    play(3, { ana, luis: { ...ana, mapId: 70, outdoors: false } });
    const { self, friends } = overworld.where();
    expect([...friends.keys()]).toEqual(['ana']);
    const spot = friends.get('ana')!;
    expect(spot.x).toBeLessThan(self!.x); // dos casillas a la izquierda
    expect(spot.y).toBeLessThan(self!.y); // y una más arriba
  });

  test('lejos, fuera de la pantalla y del lado en que está', () => {
    const { overworld, play } = start();
    play(3, { ana: { ...ana, x: 700 } });
    expect(overworld.where().friends.get('ana')!.x).toBeGreaterThan(256);
  });

  test('sin mapa en marcha, nadie', () => {
    const { game, overworld, play } = start();
    play(3, { ana });
    game.leaveMap();
    expect(overworld.where()).toEqual({ self: null, friends: new Map() });
  });
});

describe('show: los amigos en tu mapa', () => {
  test('un amigo aparece donde está, atravesable y sin quedarse para siempre', () => {
    const { game, play } = start();
    expect(play(3, { ana })).toEqual(['ana']);
    expect(game.friends).toMatchObject([{ map: 33, sprite: 97, x: 652, z: 407, facing: 1 }]);
    expect(game.friends[0].flags & NOCLIP).toBe(NOCLIP);
    expect(game.friends[0].flags & KEEP).toBe(0);
  });

  test('anda de casilla en casilla hasta donde está ahora, y acaba mirando hacia donde mira', () => {
    const { game, play } = start();
    play(3, { ana });
    const there: Actor = { ...ana, x: 651, facing: 'up' };
    play(8, { ana: there });
    expect(game.friends[0]).toMatchObject({ x: 651, facing: 2 }); // a medio paso, mirando a la izquierda
    play(12, { ana: there });
    expect(game.friends[0]).toMatchObject({ x: 651, z: 407, facing: 0 });
  });

  test('siempre es el mismo personaje: andar no lo crea otra vez', () => {
    const { game, play } = start();
    play(3, { ana });
    const at = game.friends[0].at;
    for (let i = 1; i <= 5; i++) play(17, { ana: { ...ana, x: ana.x - i } });
    expect(game.friends).toMatchObject([{ at, x: 647 }]);
  });

  test.each([
    ['walk', 12],
    ['run', 88],
    ['bike', 16],
    ['surf', 16],
  ] as const)('su paso (%s) es el suyo', async (pace, order) => {
    const { game, play } = await startReady();
    play(3, { ana: { ...ana, pace } });
    play(2, { ana: { ...ana, pace, x: 653 } });
    expect(game.r(game.friends[0].at + 0xa4)).toBe(order + 3);
  });

  test('con retraso va más deprisa, y alcanza su sitio', () => {
    const { game, play } = start();
    play(3, { ana });
    play(2, { ana: { ...ana, x: 649 } });
    expect(game.r(game.friends[0].at + 0xa4)).toBe(20 + 2);
    play(40, { ana: { ...ana, x: 649 } });
    expect(game.friends[0]).toMatchObject({ x: 649 });
  });

  test.each([
    ['walk', 16],
    ['run', 8],
    ['bike', 4],
    ['surf', 8],
  ] as const)('sigue a quien no para (%s, una casilla cada %i fotogramas) sin quedarse atrás ni dar saltos', async (pace, frames) => {
    const { game, play } = await startReady();
    play(3, { ana: { ...ana, pace } });
    const at = game.friends[0].at;
    let behind = 0;
    let arrives = { ...ana, pace } as Actor;
    for (let f = 0; f < frames * 40; f++) {
      const now: Actor = { ...ana, pace, facing: 'left', x: ana.x - Math.floor(f / frames) };
      if (f % 4 === 0) arrives = now; // por la sala llega como mucho 15 veces por segundo
      play(1, { ana: arrives });
      behind = Math.max(behind, Math.abs(game.friends[0]?.x - now.x));
    }
    play(60, { ana: arrives });
    expect(game.friends).toMatchObject([{ at, x: arrives.x }]);
    expect(behind).toBeLessThanOrEqual(2);
  });

  test('si está a más de tres casillas de su sitio, aparece allí en vez de cruzar el mapa', () => {
    const { game, play } = start();
    play(3, { ana });
    play(5, { ana: { ...ana, x: 660, y: 400 } });
    expect(game.friends).toMatchObject([{ x: 660, z: 400 }]);
  });

  test('al subirse a la bici cambia de aspecto', () => {
    const { game, play } = start();
    play(3, { ana });
    play(5, { ana: { ...ana, pace: 'bike' } });
    expect(game.friends).toMatchObject([{ sprite: 98 }]);
  });

  test('al subirse al agua cambia de aspecto', async () => {
    const { game, play } = await startReady();
    play(3, { ana });
    play(5, { ana: { ...ana, pace: 'surf' } });
    expect(game.friends).toMatchObject([{ sprite: 179 }]);
  });

  test('en otra zona de exteriores se ve si está a 20 casillas o menos; las coordenadas siguen', () => {
    const { game, play } = start();
    expect(play(3, { ana: { ...ana, mapId: 67, x: 634 } })).toEqual(['ana']);
    expect(game.friends).toMatchObject([{ map: 33, x: 634 }]);
    expect(play(5, { ana: { ...ana, mapId: 67, x: 633 } })).toEqual([]);
    expect(game.friends).toEqual([]);
  });

  test.each([
    ['en otra casa, aunque coincida la casilla', { mapId: 70, outdoors: false }],
    ['en otro mundo', { world: 'sinnoh' }],
  ])('%s no se ve', (_where, change) => {
    const { game, play } = start();
    expect(play(5, { ana: { ...ana, ...change } })).toEqual([]);
    expect(game.friends).toEqual([]);
  });

  test('una casilla disparatada (la escribe otro jugador) no llega al juego, aunque diga que está en tu mapa', () => {
    const { game, play } = start();
    expect(play(5, { ana: { ...ana, x: 65535, y: 65535 } })).toEqual([]);
    expect(game.friends).toEqual([]);
    expect(play(5, { ana: { ...ana, x: 554 } })).toEqual(['ana']); // lejos, pero en el mismo mapa
  });

  test('dentro de la misma casa sí', () => {
    const { game, play } = start();
    game.enterMap(70, 4, 8, 97);
    expect(play(3, { ana: { ...ana, mapId: 70, x: 5, y: 7, outdoors: false } })).toEqual(['ana']);
  });

  test('varios a la vez, cada uno a lo suyo; si uno se va, los demás siguen', () => {
    const { game, play } = start();
    const leo: Actor = { ...ana, x: 650, look: 'boy' };
    expect(play(6, { ana, leo })).toEqual(['ana', 'leo']);
    expect(new Set(game.friends.map((f) => f.id)).size).toBe(2);
    const leoAt = game.friends.find((f) => f.x === 650)!.at;
    expect(play(4, { leo })).toEqual(['leo']);
    expect(game.friends).toMatchObject([{ at: leoAt, sprite: 0 }]);
  });

  test('siete como mucho', () => {
    const { game, play } = start(20);
    const many = Object.fromEntries(Array.from({ length: 9 }, (_, i) => [`p${i}`, { ...ana, x: 640 + i }]));
    expect(play(30, many)).toHaveLength(7);
    expect(game.friends).toHaveLength(7);
  });

  test('si el juego no puede crear a nadie más, lo reintenta al segundo, no en cada fotograma', () => {
    const { game, play } = start();
    game.roomForMore = false;
    play(30, { ana });
    game.roomForMore = true;
    expect(play(10, { ana })).toEqual([]);
    expect(play(40, { ana })).toEqual(['ana']);
  });
});

describe('show: el Pokémon que sigue a cada amigo (ADR 0049)', () => {
  const geodude: Follower = { species: 74, form: 0, female: false, shiny: false, x: 652, y: 406, facing: 'down' };
  const withMon: Actor = { ...ana, follower: geodude };

  test('aparece donde está, con su dibujo, atravesable, sin quedarse para siempre y con sus datos', async () => {
    const { game, play } = await startReady();
    expect(play(6, { ana: withMon })).toEqual(['ana']);
    expect(game.friends).toHaveLength(1);
    expect(game.followers).toMatchObject([{ id: 239, map: 33, sprite: 503, x: 652, z: 406, facing: 1, param: [74, 0x100 + 74, 0] }]);
    expect(game.followers[0].flags & NOCLIP).toBe(NOCLIP);
    expect(game.followers[0].flags & KEEP).toBe(0);
  });

  test('con su variocolor, que el juego ya ve al preparar su dibujo', async () => {
    const { game, play } = await startReady();
    play(6, { ana: { ...ana, follower: { ...geodude, shiny: true } } });
    expect(game.followers[0].param[2] & 1).toBe(1);
    expect(game.drawnAs.get(game.followers[0].at)).toEqual({ id: 239, shiny: true });
  });

  test('sus datos se ponen al crearlo, una vez, no en cada fotograma', async () => {
    const { game, play } = await startReady();
    play(30, { ana: withMon });
    expect(game.paramCalls).toBe(1);
  });

  test('si cambia el variocolor, se crea de nuevo: el juego elige su paleta al crearlo', async () => {
    const { game, play } = await startReady();
    play(6, { ana: withMon });
    play(8, { ana: { ...ana, follower: { ...geodude, shiny: true } } });
    expect(game.followers).toMatchObject([{ param: [74, 0x100 + 74, 1] }]);
    expect(game.paramCalls).toBe(2);
  });

  test('hasta que el juego no está listo para dibujarlo como el tuyo, no se pone', async () => {
    const { game, play } = await startReady();
    game.ram.fill(0, game.fieldOverlay.base - 0x02000000, game.fieldOverlay.base - 0x02000000 + game.fieldOverlay.code.length);
    expect(play(6, { ana: withMon })).toEqual(['ana']);
    expect(game.followers).toEqual([]);
  });

  test('anda hasta donde está ahora, al paso de su jugador', async () => {
    const { game, play } = await startReady();
    play(6, { ana: withMon });
    const at = game.followers[0].at;
    play(40, { ana: { ...withMon, x: 651, follower: { ...geodude, x: 651, facing: 'left' } } });
    expect(game.followers).toMatchObject([{ at, x: 651, z: 406, facing: 2 }]);
  });

  test('si cambia de Pokémon, se cambia', async () => {
    const { game, play } = await startReady();
    play(6, { ana: withMon });
    play(8, { ana: { ...ana, follower: { ...geodude, species: 156 } } });
    expect(game.followers).toMatchObject([{ sprite: 586, param: [156, 0x100 + 156, 0] }]);
  });

  test('si deja de llevarlo (la bici, el Surf), se quita, y el amigo sigue', async () => {
    const { game, play } = await startReady();
    play(6, { ana: withMon });
    expect(play(3, { ana })).toEqual(['ana']);
    expect(game.followers).toEqual([]);
    expect(game.friends).toHaveLength(1);
  });

  test('cada amigo con el suyo; si uno se va, se van él y su Pokémon', async () => {
    const { game, play } = await startReady();
    const luis: Actor = { ...ana, x: 656, follower: { ...geodude, species: 156, x: 656, y: 406 } };
    play(12, { ana: withMon, luis });
    expect(game.followers.map((o) => o.id).sort()).toEqual([239, 240]);
    play(6, { luis });
    expect(game.friends.map((o) => o.id)).toEqual([233]);
    expect(game.followers).toMatchObject([{ id: 240, sprite: 586 }]);
  });

  test('con un menú, una puerta o un combate se quita, como su jugador', async () => {
    const { game, play } = await startReady();
    play(6, { ana: withMon });
    game.busy = true;
    play(4, { ana: withMon });
    expect(game.followers).toEqual([]);
    game.busy = false;
    play(6, { ana: withMon });
    expect(game.followers).toHaveLength(1);
  });

  test('un resto de un estado o de una partida se borra, aunque no haya nadie en la sala', async () => {
    const { game, play } = await startReady();
    game.put(241, 33, 503, 650, 400, 1);
    play(3);
    expect(game.followers).toEqual([]);
  });

  test.each(['getSprite', 'offset', 'setParams', 'redraw'] as const)('en una versión sin %s, el amigo se ve sin su Pokémon', async (withoutFollower) => {
    const { game, play } = await startReady(undefined, { withoutFollower });
    expect(play(6, { ana: withMon })).toEqual(['ana']);
    expect(game.followers).toEqual([]);
  });

  test('pide el variocolor al juego solo mientras hay algún Pokémon que enseñar', async () => {
    const game = new FakeGame();
    game.enterMap(33, 654, 408);
    const ports = new PortRegistry();
    ports.set(MEMORY, game.memory);
    const look = { keep: vi.fn(() => null) };
    const overworld = createOverworld({ locale: 'es', ports }, hgss, { monLook: look });
    overworld.show(new Map([['ana', ana]]));
    expect(look.keep).not.toHaveBeenCalled();
    overworld.show(new Map([['ana', withMon]]));
    expect(look.keep).toHaveBeenCalledWith({ create: 0x0205e294, setParams: 0x02069ee8, redraw: 0x0205e3ac });
    overworld.show(new Map([['ana', { ...withMon, mapId: 70, outdoors: false }]]));
    expect(look.keep).toHaveBeenCalledTimes(1);
  });

  test.each([
    ['a cientos de casillas', { x: 652 + 300, y: 406 }],
    ['a tres casillas', { x: 652, y: 404 }],
  ])('uno %s de su jugador no llega al juego: la casilla la escribe otro jugador', async (_where, far) => {
    const { game, play } = await startReady();
    expect(play(10, { ana: { ...ana, follower: { ...geodude, ...far } } })).toEqual(['ana']);
    expect(game.friends).toHaveLength(1);
    expect(game.followers).toEqual([]);
  });

  test('pegado a su jugador, en diagonal, sí (al girar se queda un paso atrás)', async () => {
    const { game, play } = await startReady();
    play(10, { ana: { ...ana, follower: { ...geodude, x: 653, y: 406 } } });
    expect(game.followers).toHaveLength(1);
  });

  test('tu propio Pokémon no se toca', async () => {
    const { game, play } = await startReady();
    const mine = game.follow(81);
    play(6, { ana: withMon });
    expect(game.objects().find((o) => o.at === mine.at)).toMatchObject({ id: 253, sprite: 503 });
  });
});

describe('show: un amigo haciendo Surf (#133)', () => {
  const surfing: Actor = { ...ana, pace: 'surf' };

  test('sale sentado, con su aspecto, y con el Pokémon de Surf debajo, que le sigue', async () => {
    const { game, play } = await startReady();
    expect(play(6, { ana: surfing })).toEqual(['ana']);
    expect(game.friends).toMatchObject([{ sprite: 179, x: 652, z: 407 }]);
    expect(game.surfMounts).toEqual([{ at: game.friends[0].at, x: 652, z: 407, facing: 1, follow: 1 }]);
  });

  test('el chico, con el suyo', async () => {
    const { game, play } = await startReady();
    play(6, { ana: { ...surfing, look: 'boy' } });
    expect(game.friends).toMatchObject([{ sprite: 178 }]);
  });

  test('el Pokémon de Surf se pone una vez, no en cada fotograma ni al moverse', async () => {
    const { game, play } = await startReady();
    play(6, { ana: surfing });
    const at = game.friends[0].at;
    play(40, { ana: { ...surfing, x: 650, facing: 'left' } });
    expect(game.friends).toMatchObject([{ at, x: 650 }]);
    expect(game.surfMounts).toHaveLength(1);
  });

  test('al bajar del agua vuelve a ir a pie, sin él; al subir otra vez se le pone de nuevo', async () => {
    const { game, play } = await startReady();
    play(6, { ana: surfing });
    play(6, { ana });
    expect(game.friends).toMatchObject([{ sprite: 97 }]);
    expect(game.surfMounts).toHaveLength(1);
    play(6, { ana: surfing });
    expect(game.friends).toMatchObject([{ sprite: 179 }]);
    expect(game.surfMounts.map((m) => m.at)).toEqual([expect.any(Number), game.friends[0].at]);
  });

  test('si el juego lo quita (al cruzar a otra zona), al volver a aparecer se le pone otra vez, aunque sea en el mismo hueco', async () => {
    const { game, play } = await startReady();
    play(6, { ana: surfing });
    const at = game.friends[0].at;
    game.crossTo(67, 575, 400);
    play(6, { ana: { ...surfing, mapId: 67, x: 577, y: 400 } });
    expect(game.friends).toMatchObject([{ at, map: 67, x: 577 }]);
    expect(game.surfMounts.map((m) => m.at)).toEqual([at, at]);
  });

  test('si el trozo del mapa no tiene la función, al que hace Surf no se le dibuja; a los demás sí', async () => {
    const { game, play } = await startReady(undefined, { overlay: { broken: 3 } });
    expect(play(6, { ana: surfing, leo: { ...ana, x: 650 } })).toEqual(['leo']);
    expect(game.friends).toMatchObject([{ x: 650 }]);
    expect(game.surfMounts).toEqual([]);
  });

  test('hasta que se ha leído la ROM, tampoco', () => {
    const { game, play } = start();
    expect(play(6, { ana: surfing })).toEqual([]);
    expect(game.friends).toEqual([]);
  });
});

describe('show: que nadie se quede en la partida', () => {
  test('en cuanto empieza un menú, una puerta o un combate se quitan todos, y vuelven al terminar', () => {
    const { game, play } = start();
    const leo = { ...ana, x: 650 };
    play(6, { ana, leo });
    game.busy = true;
    expect(play(4, { ana, leo })).toEqual([]);
    expect(game.friends).toEqual([]);
    play(60, { ana, leo });
    expect(game.friends).toEqual([]);
    game.busy = false;
    expect(play(6, { ana, leo })).toEqual(['ana', 'leo']);
  });

  test('un resto de un estado, un combate o una partida se borra, aunque no haya nadie en la sala', () => {
    const { game, play } = start();
    game.put(234, 33, 97, 600, 400, 1);
    game.put(232, 33, 0, 601, 400, 1);
    play(6);
    expect(game.friends).toEqual([]);
  });

  test('si quedan dos con el mismo número, sobra uno', () => {
    const { game, play } = start();
    play(3, { ana });
    game.put(game.friends[0].id, 33, 97, 600, 400, 1);
    play(4, { ana });
    expect(game.friends).toMatchObject([{ x: 652 }]);
  });

  test('el que vuelve de un combate se sigue atravesando', () => {
    const { game, play } = start();
    play(3, { ana });
    game.w(game.friends[0].at, game.friends[0].flags & ~NOCLIP); // el juego quita esa marca al rehacer el mapa
    play(1, { ana });
    expect(game.friends[0].flags & NOCLIP).toBe(NOCLIP);
  });

  test('los personajes del juego no se tocan', () => {
    const { game, play } = start();
    const npc = game.put(4, 33, 317, 650, 400, 2)!;
    const before = game.ram.slice(npc - 0x02000000, npc - 0x02000000 + 300);
    play(20, { ana });
    play(20);
    expect(game.ram.slice(npc - 0x02000000, npc - 0x02000000 + 300)).toEqual(before);
  });

  test('al cruzar a otra zona el juego lo quita, y vuelve a aparecer en la nueva', () => {
    const { game, play } = start();
    play(3, { ana });
    game.crossTo(67, 575, 400);
    expect(game.friends).toEqual([]);
    expect(play(3, { ana: { ...ana, x: 577, y: 400 } })).toEqual(['ana']);
    expect(game.friends).toMatchObject([{ map: 67, x: 577 }]);
  });
});

describe('show: mientras hablas (un diálogo, un cartel, un entrenador)', () => {
  /** Guiones que no guardan: mensaje, esperar a un botón y cerrar. */
  const CHAT = '2d 00 01 32 00 35 00 02 00';
  const SAVE = 'fe 00 0c 80';
  const COPY = '43 02 2f 03 00';
  const CALL_SAVE = '14 00 d6 07';

  test('el amigo sigue ahí, y es el mismo', () => {
    const { game, play } = start();
    play(3, { ana });
    const at = game.friends[0].at;
    game.talk({ number: 2, files: [CHAT] });
    for (let i = 0; i < 60; i++) {
      expect(play(1, { ana })).toEqual(['ana']);
      expect(game.friends).toMatchObject([{ at }]);
    }
  });

  test('y sigue andando, aunque el juego deje quietos a los suyos', () => {
    const { game, play } = start();
    const npc = game.put(4, 33, 317, 650, 400, 2)!;
    play(3, { ana });
    game.talk({ number: 2, files: [CHAT] });
    play(20, { ana: { ...ana, x: 651 } });
    expect(game.friends).toMatchObject([{ x: 651 }]);
    expect(game.r(npc) & PAUSED).toBe(PAUSED);
  });

  test('el que llega mientras hablas aparece, y el que se va desaparece', () => {
    const { game, play } = start();
    game.talk({ number: 2, files: [CHAT] });
    expect(play(4, { ana })).toEqual(['ana']);
    expect(play(4)).toEqual([]);
    expect(game.friends).toEqual([]);
  });

  test.each([
    ['un entrenador', 3004, [CHAT]],
    ['la enfermera, que está en el mismo archivo que el guion de guardar', 2002, [`${CHAT} ${SAVE}`]],
    ['alguien que llama a un guion de ese archivo (un cartel, recibir un objeto)', 2, [CHAT, `${CHAT} ${SAVE}`]],
    ['un guion que aún no ha cargado su archivo', 2, []],
  ])('con %s sigue ahí', (_who, number, files) => {
    const { play, game } = start();
    play(3, { ana });
    game.talk({ number, files });
    expect(play(30, { ana })).toEqual(['ana']);
  });

  test.each([
    ['el de guardar', 2006, [`${CHAT} ${SAVE}`]],
    ['el de guardar, recién empezado', 2006, []],
    ['el otro que usa su código', 2005, [`${CHAT} ${SAVE}`]],
    ['uno del mapa que guarda', 2, [`${CHAT} ${SAVE}`]],
    ['uno que copia los personajes a la partida', 2, [`${CHAT} ${COPY}`]],
    ['uno que llama al de guardar', 2, [`${CHAT} ${CALL_SAVE}`]],
    ['uno que llama a otro que llama al de guardar', 2, [CHAT, `${CHAT} ${CALL_SAVE}`]],
  ])('con un guion que puede guardar se quitan todos: %s', (_which, number, files) => {
    const { play, game } = start();
    const leo = { ...ana, x: 650 };
    play(6, { ana, leo });
    game.talk({ number, files });
    expect(play(4, { ana, leo })).toEqual([]);
    expect(game.friends).toEqual([]);
    game.busy = false;
    expect(play(6, { ana, leo })).toEqual(['ana', 'leo']);
  });

  test.each([
    ['lo ha empezado otra tarea, que puede guardar después', 'caller', 0x022a0c00],
    ['es de otro mapa', 'field', 0x022a0c00],
    ['no lleva la marca de los guiones', 'check', 1],
    ['el juego tiene otras órdenes', 'commands', 900],
    ['su archivo no está en memoria', 'file', 0],
    ['no se sabe dónde acaba su archivo', 'block', 0],
    ['su archivo es más pequeño que su cabecera', 'size', 8],
    ['su archivo es desmesurado', 'size', 0x100000],
  ] as const)('si el guion no cuadra, tampoco se arriesga: %s', (_why, what, value) => {
    const { play, game } = start();
    play(3, { ana });
    game.talk({ number: 2, files: [CHAT] });
    game.spoilScript(what, value);
    expect(play(4, { ana })).toEqual([]);
    expect(game.friends).toEqual([]);
  });
});

describe('si algo no cuadra, no se escribe nada', () => {
  const untouched = (change: (game: FakeGame) => void) => {
    const { game, play } = start();
    change(game);
    const before = game.ram.slice();
    expect(play(5, { ana })).toEqual([]);
    expect(game.ram).toEqual(before);
  };

  test('fuera del mapa', () => untouched((g) => g.leaveMap()));
  test('una lista de personajes desmesurada', () => untouched((g) => g.w(0x022a1004, 5000)));
  test('sin protagonista', () => untouched((g) => g.w(g.player.at + 8, 3)));
  test('con dos protagonistas', () => untouched((g) => g.put(255, 1, 0, 1, 1, 1)));
  test('el protagonista lejos de donde dice el mapa', () => untouched((g) => g.w(g.player.at + 100, 10)));
  test('su tarea es de otro', () => untouched((g) => g.w(g.r(g.player.at + 0xb0) + 16, 0x02200000)));

  test('una versión que no se reconoce: se dice, y deja de buscar', () => {
    const { game, overworld, play } = start();
    game.ram.fill(0, 0x5e294, 0x5e2b4);
    play(1, { ana });
    expect(overworld.self()).toMatchObject({ reason: 'El juego aún está arrancando' });
    for (let i = 0; i < 15; i++) {
      vi.advanceTimersByTime(1000);
      overworld.self();
    }
    expect(overworld.self()).toMatchObject({ reason: 'Esta versión del juego no se reconoce' });
    const reads = vi.spyOn(game.memory, 'read');
    vi.advanceTimersByTime(60_000);
    expect(overworld.show(new Map([['ana', ana]]))).toEqual([]);
    expect(reads).not.toHaveBeenCalled();
  });

  test('con un mapa en marcha que no tiene la forma esperada, acaba diciendo que no se reconoce', () => {
    const { game, overworld } = start();
    game.w(0x022a1004, 5000); // la lista de personajes
    expect(overworld.self()).toBe('away'); // puede ser un momento raro: un cambio de mapa
    vi.advanceTimersByTime(9000);
    expect(overworld.self()).toBe('away');
    vi.advanceTimersByTime(2000);
    expect(overworld.self()).toMatchObject({ reason: 'Esta versión del juego no se reconoce' });
    game.enterMap(33, 654, 408); // si luego cuadra, vale
    expect(overworld.self()).toMatchObject({ mapId: 33 });
  });

  test('si el protagonista nunca está donde dice el mapa, también acaba diciendo que no se reconoce', () => {
    const { game, overworld } = start();
    game.w(game.player.at + 100, 10);
    expect(overworld.self()).toBe('away');
    vi.advanceTimersByTime(11_000);
    expect(overworld.self()).toMatchObject({ reason: 'Esta versión del juego no se reconoce' });
  });

  test('salir del mapa vuelve a empezar la espera', () => {
    const { game, overworld } = start();
    game.w(0x022a1004, 5000);
    overworld.self();
    vi.advanceTimersByTime(9000);
    game.leaveMap();
    expect(overworld.self()).toBe('away');
    game.enterMap(33, 654, 408);
    game.w(0x022a1004, 5000);
    overworld.self();
    vi.advanceTimersByTime(2000);
    expect(overworld.self()).toBe('away');
  });

  test('en la pantalla de título, el tiempo que sea, solo está ausente', () => {
    const { game, overworld } = start();
    game.leaveMap();
    for (let i = 0; i < 5; i++) {
      expect(overworld.self()).toBe('away');
      vi.advanceTimersByTime(10_000);
    }
  });

  test('un mapa raro después de haberlo reconocido es solo un momento', () => {
    const { game, overworld } = start();
    expect(overworld.self()).toMatchObject({ mapId: 33 });
    game.w(0x022a1004, 5000);
    expect(overworld.self()).toBe('away');
    vi.advanceTimersByTime(60_000);
    expect(overworld.self()).toBe('away');
  });

  test('el código del juego tarda un poco en estar en la memoria: se busca hasta que aparece', () => {
    const { game, overworld } = start();
    const code = game.ram.slice(0x5e294, 0x5e2b4);
    game.ram.fill(0, 0x5e294, 0x5e2b4);
    expect(isUnavailable(overworld.self())).toBe(true);
    game.ram.set(code, 0x5e294);
    vi.advanceTimersByTime(1000);
    expect(overworld.self()).toMatchObject({ mapId: 33 });
  });

  test('sin memoria no está disponible', () => {
    const overworld = createOverworld({ locale: 'es', ports: new PortRegistry() }, hgss);
    expect(isUnavailable(overworld.self())).toBe(true);
    expect(overworld.show(new Map([['ana', ana]]))).toEqual([]);
  });
});

test('al hablar se queda mirando al jugador aunque se mueva en remoto y al irse no hereda la charla otro amigo', () => {
  const game = new FakeGame();
  game.enterMap(33, 654, 408);
  const ports = new PortRegistry();
  ports.set(MEMORY, game.memory);
  let active = false;
  const talk = {
    current: () => (active ? (game.friends[0]?.id ?? null) : null),
    cancel: vi.fn(() => {
      active = false;
    }),
    peer: null as string | null,
  };
  const map = createOverworld({ locale: 'es', ports }, hgss, { talk });
  const play = (name: string, actor: Actor) => {
    for (let i = 0; i < 20; i++) {
      map.show(new Map([[name, actor]]));
      game.tick();
    }
  };
  play('ana', { ...ana, x: 654, y: 409 });
  game.busy = true;
  active = true;
  play('ana', { ...ana, x: 670, pace: 'bike' });
  expect(talk.peer).toBe('ana');
  expect(game.friends[0]).toMatchObject({ x: 654, z: 409, facing: 0 });
  play('luis', ana);
  expect(talk.cancel).toHaveBeenCalled();
  expect(talk.peer).toBeNull();
});
describe('Platino: el mismo mapa con otros números, y sin Pokémon que sigue (#217)', () => {
  const found = dataFor('platinum');
  if (!hasMap(found)) throw new Error('A Platino le faltan los datos del mapa');
  const pt = found;
  const lucas: Actor = { ...ana, world: 'sinnoh' };

  test('dice cómo te ven, en Sinnoh y sin Pokémon que sigue', () => {
    const { overworld } = start(undefined, undefined, pt);
    expect(overworld.self()).toEqual({ world: 'sinnoh', mapId: 33, x: 654, y: 408, outdoors: true, facing: 'down', look: 'boy', pace: 'walk' });
  });

  test('un amigo aparece, anda y se quita; el de otro mundo no se ve', () => {
    const { play, game } = start(undefined, undefined, pt);
    expect(play(15, { lucas, ana })).toEqual(['lucas']);
    expect(game.friends).toMatchObject([{ x: 652, z: 407, sprite: 97 }]);
    play(60, { lucas: { ...lucas, x: 650 } });
    expect(game.friends).toMatchObject([{ x: 650, z: 407 }]);
    play(5);
    expect(game.friends).toEqual([]);
  });

  test('dice dónde sale en la pantalla', () => {
    const { overworld, play } = start(undefined, undefined, pt);
    play(15, { lucas });
    const { self, friends } = overworld.where();
    expect(self?.x).toBeCloseTo(128, 0);
    expect(friends.has('lucas')).toBe(true);
  });

  test('haciendo Surf, con su Pokémon debajo', async () => {
    const { play, game } = await startReady(undefined, undefined, pt);
    expect(play(15, { lucas: { ...lucas, pace: 'surf' } })).toEqual(['lucas']);
    expect(game.surfMounts).toHaveLength(1);
  });

  test.each([
    [210, 'boy'],
    [211, 'girl'],
  ] as const)('en el gimnasio de Ciudad Corazón el protagonista lleva otro dibujo (%i): va a pie (%s)', (sprite, look) => {
    const { game, overworld } = start(undefined, undefined, pt);
    game.w(game.player.at + 16, sprite);
    expect(overworld.self()).toMatchObject({ look, pace: 'walk' });
  });

  test('en HeartGold/SoulSilver ese dibujo no es del protagonista', () => {
    const { game, overworld } = start();
    game.w(game.player.at + 16, 210);
    expect(overworld.self()).toBe('hidden');
  });

  test('en el Mundo Distorsión no se ve a nadie', () => {
    const { game, overworld, play } = start(undefined, undefined, pt);
    game.enterMap(573, 654, 408);
    expect(overworld.self()).toBe('hidden');
    expect(play(15, { lucas: { ...lucas, mapId: 573 } })).toEqual([]);
  });

  test('en el Subsuelo el mapa está en la pantalla de abajo', () => {
    const { game, overworld, play } = start(undefined, undefined, pt);
    game.enterMap(2, 104, 424, 5);
    const roark = { ...lucas, mapId: 2, x: 103, y: 424, outdoors: false };
    expect(play(15, { roark })).toEqual(['roark']);
    const { self, friends } = overworld.where();
    expect([self?.screen, friends.get('roark')?.screen]).toEqual([1, 1]);
    game.enterMap(33, 654, 408);
    expect(overworld.where().self?.screen).toBe(0);
  });

  test('en el Subsuelo no se dibuja a quien diga que hace Surf: el juego no carga allí ese Pokémon', async () => {
    const { game, play } = await startReady(undefined, undefined, pt);
    game.enterMap(2, 104, 424, 5);
    expect(play(15, { lucas: { ...lucas, mapId: 2, x: 103, y: 424, outdoors: false, pace: 'surf' } })).toEqual([]);
    expect(game.surfMounts).toEqual([]);
  });

  const CHAT = '16 00 2c 00 05 00 31 00 02 00';
  test.each([
    ['uno corriente', 2, CHAT, 1],
    ['el de guardar', 2005, CHAT, 0],
    ['uno del mapa que guarda', 2, `${CHAT} 2d 01 0c 80`, 0],
    ['uno que copia los personajes', 2, `${CHAT} b2 02`, 0],
    ['la enfermera, en el mismo archivo que el de guardar', 2002, `${CHAT} 2d 01 0c 80`, 1],
  ])('al hablar, con %s', (_what, number, file, left) => {
    const { play, game } = start(undefined, undefined, pt);
    play(15, { lucas });
    game.talk({ number, files: [file] });
    play(10, { lucas });
    expect(game.friends).toHaveLength(left);
  });

  test('detrás de los dos contextos de un guion hay otra cosa, que no se toma por otro guion', () => {
    const { play, game } = start(undefined, undefined, pt);
    play(15, { lucas });
    game.talk({ number: 2, files: [CHAT] });
    game.spoilScript('third', 0x02345678);
    expect(play(10, { lucas })).toEqual(['lucas']);
  });
});

describe('Diamante: como Platino, con sus números (#272)', () => {
  const found = dataFor('diamond');
  if (!hasMap(found)) throw new Error('A Diamante le faltan los datos del mapa');
  const dp = found;
  const lucas: Actor = { ...ana, world: 'sinnoh' };

  test('un amigo aparece, anda y se quita, y sale en la pantalla', () => {
    const { game, overworld, play } = start(undefined, undefined, dp);
    expect(overworld.self()).toEqual({ world: 'sinnoh', mapId: 33, x: 654, y: 408, outdoors: true, facing: 'down', look: 'boy', pace: 'walk' });
    expect(play(15, { lucas })).toEqual(['lucas']);
    expect(overworld.where().friends.has('lucas')).toBe(true);
    play(60, { lucas: { ...lucas, x: 650 } });
    expect(game.friends).toMatchObject([{ x: 650, z: 407 }]);
    play(5);
    expect(game.friends).toEqual([]);
  });

  test.each([454, 464])('en el mapa %i, que en Platino es otro sitio, no se ve a nadie', (map) => {
    const { game, overworld, play } = start(undefined, undefined, dp);
    game.enterMap(map, 654, 408);
    expect(overworld.self()).toBe('hidden');
    expect(play(15, { lucas: { ...lucas, mapId: map } })).toEqual([]);
  });

  test('al hablar siguen, salvo con un guion que guarda', () => {
    for (const [number, left] of [
      [2, 1],
      [2006, 0],
    ] as const) {
      const { play, game } = start(undefined, undefined, dp);
      play(15, { lucas });
      game.talk({ number, files: ['16 00 2c 00 05 00 31 00 02 00'] });
      play(10, { lucas });
      expect(game.friends).toHaveLength(left);
    }
  });

  // Perla Europa (721) no trae la última orden de Diamante España (722); las demás son las mismas (#276).
  test.each([
    [721, 1],
    [722, 1],
    [720, 0],
    [723, 0],
  ])('al hablar en una edición con %i órdenes quedan %i', (commands, left) => {
    const { play, game } = start(undefined, undefined, dp);
    play(15, { lucas });
    game.talk({ number: 2, files: ['16 00 2c 00 05 00 31 00 02 00'] });
    game.spoilScript('commands', commands);
    play(10, { lucas });
    expect(game.friends).toHaveLength(left);
  });
});
