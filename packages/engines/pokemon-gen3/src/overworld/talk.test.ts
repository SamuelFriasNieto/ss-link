import { isUnavailable } from '@ss-link/core';
import { type Actor, FRIEND_INTERACTION, OVERWORLD, PLAYER_BATTLE } from '@ss-link/family-pokemon';
import { describe, expect, test } from 'vitest';
import { sessionOf } from '../test/fake-game';
import { FakeMap } from '../test/fake-map';
import { FIRST_ID } from './code';

const A = 1;
const RIGHT = 0x10;
/** Lo que tarda en caducar la espera, de sobra. */
const LONG = 90;

/** Con Ana a la derecha del jugador, que la mira. */
function setup(over: Partial<Actor> = {}) {
  const game = new FakeMap();
  game.person(0, { id: 0xff, graphic: 0, x: 10, y: 10, facing: 4 });
  game.set(game.version.objects + 2, [1]);
  const { ctx } = sessionOf(game);
  const overworld = ctx.capabilities.get(OVERWORLD);
  const talk = ctx.capabilities.get(FRIEND_INTERACTION);
  if (isUnavailable(overworld) || isUnavailable(talk)) throw new Error('no hay mapa');
  const me = overworld.self();
  if (typeof me === 'string' || isUnavailable(me)) throw new Error('no hay mapa');
  const ana: Actor = { ...me, x: me.x + 1, ...over };
  let friends = new Map([['ana', ana]]);
  /** Un fotograma del juego y un aviso al motor. */
  const frame = (keys = 0) => {
    game.step(keys);
    overworld.show(friends);
  };
  const wait = (frames: number) => {
    for (let i = 0; i < frames; i++) frame();
  };
  wait(6);
  if (game.friends().length !== 1) throw new Error('no se ve a Ana');
  return { game, talk, frame, wait, ana, put: (list: Record<string, Actor>) => (friends = new Map(Object.entries(list))) };
}

describe('pulsar A ante un amigo', () => {
  test('sin nadie que escuche no hace nada', () => {
    const { game, talk, frame } = setup();
    frame(A);
    frame(RIGHT);
    expect(talk.peer).toBeNull();
    expect(game.keys).toEqual([RIGHT, RIGHT]);
  });

  test('dice con quién, y el juego deja de recibir las teclas hasta que se suelta', () => {
    const { game, talk, frame, wait } = setup();
    expect(talk.listen()).toBe(true);
    frame(A);
    expect(game.keys).toEqual([A, A]);
    expect(talk.peer).toBe('ana');
    wait(LONG);
    frame(RIGHT | A);
    expect(game.keys).toEqual([0, 0]);
    expect(talk.peer).toBe('ana');
    talk.cancel();
    expect(talk.peer).toBeNull();
    frame(RIGHT);
    expect(game.keys).toEqual([RIGHT, RIGHT]);
    wait(3);
    expect(talk.peer).toBeNull();
  });

  test('si se deja de renovar, caduca sola', () => {
    const { game, talk, frame } = setup();
    talk.listen();
    frame(A);
    for (let i = 0; i < LONG; i++) game.step(RIGHT);
    expect(game.keys).toEqual([RIGHT, RIGHT]);
  });

  test('una espera que viene en un estado guardado se suelta', () => {
    const { game, talk, frame } = setup();
    talk.listen();
    frame(A);
    const other = sessionOf(game).ctx.capabilities.get(OVERWORLD);
    if (isUnavailable(other)) throw new Error('no hay mapa');
    other.self();
    other.show(new Map());
    game.step(RIGHT);
    expect(game.keys).toEqual([RIGHT, RIGHT]);
  });

  test('la A que coge el juego es suya: un vecino, un cartel…', () => {
    const { game, talk, frame, wait } = setup();
    talk.listen();
    game.onKeys = () => game.keys[0] & A && game.set(game.version.controlsLocked, [1]);
    frame(A);
    game.set(game.version.controlsLocked, [0]);
    wait(3);
    expect(talk.peer).toBeNull();
  });

  test('a mitad de un paso, el juego no mira la A, y nosotros tampoco', () => {
    const { game, talk, frame, wait } = setup();
    talk.listen();
    game.set(game.version.avatar + 3, [1]);
    frame(A);
    game.set(game.version.avatar + 3, [2]);
    wait(3);
    expect(talk.peer).toBeNull();
    frame(A);
    expect(talk.peer).toBe('ana');
  });

  test('una A de hace rato, sin que nadie mirara, ya no cuenta', () => {
    const { game, talk, frame } = setup();
    talk.listen();
    game.step(A);
    for (let i = 0; i < LONG; i++) game.step();
    frame();
    expect(talk.peer).toBeNull();
  });

  test('acelerado, los avisos no llegan en todos los fotogramas', () => {
    const { game, talk, frame } = setup();
    talk.listen();
    game.step(A);
    for (let i = 0; i < 9; i++) game.step();
    frame();
    expect(talk.peer).toBe('ana');
  });

  test.each([
    ['a un lado', { y: 11 }],
    ['a dos casillas', { x: 16 }],
    ['a otra altura', { exact: { x: 0, y: 0, height: 16 } }],
  ] satisfies [string, Partial<Actor>][])('%s no se habla', (_, over) => {
    const { talk, frame } = setup(over);
    talk.listen();
    frame(A);
    frame();
    expect(talk.peer).toBeNull();
  });
});

describe('se suelta solo', () => {
  const talking = () => {
    const all = setup();
    all.talk.listen();
    all.frame(A);
    expect(all.talk.peer).toBe('ana');
    return all;
  };
  const free = ({ game, talk }: ReturnType<typeof setup>) => {
    expect(talk.peer).toBeNull();
    game.set(game.version.controlsLocked, [0]);
    game.step(RIGHT);
    expect(game.keys).toEqual([RIGHT, RIGHT]);
  };

  test('si el amigo se va', () => {
    const all = talking();
    all.put({});
    all.frame();
    free(all);
  });

  test('si el juego empieza algo, como un entrenador que te ve', () => {
    const all = talking();
    all.game.set(all.game.version.controlsLocked, [1]);
    all.frame();
    free(all);
  });

  test('si se tapa el mapa', () => {
    const all = talking();
    const screen = all.game.version.main + 4;
    const before = all.game.u32(screen);
    all.game.word(screen, 0x0800_0001);
    all.frame();
    expect(all.talk.peer).toBeNull();
    all.game.word(screen, before);
    free(all);
  });

  test('y no si solo anda por ahí', () => {
    const { ana, put, frame, game, talk } = talking();
    put({ ana: { ...ana, x: ana.x + 1 } });
    frame();
    expect(game.finish(FIRST_ID)).toBeGreaterThan(0);
    expect(talk.peer).toBe('ana');
  });
});

test('los combates entre jugadores aún no están, y el menú dice por qué', () => {
  expect(sessionOf(new FakeMap()).ctx.capabilities.get(PLAYER_BATTLE)).toMatchObject({ unavailable: true, reason: expect.stringContaining('Todavía no') });
});
