import { MEMORY, PortRegistry } from '@ss-link/core';
import type { Actor } from '@ss-link/family-pokemon';
import { beforeEach, describe, expect, test } from 'vitest';
import { program } from '../game';
import { CODE, FakeMap } from '../test/fake-map';
import { loadVersions } from '../versions';
import { createOverworld } from './overworld';

const ROUTE1 = 317;
const CITY = 28;
const EVENT = 0x0224f70c + program.map.event;

let game: FakeMap;
let overworld: ReturnType<typeof createOverworld>;
let friends: Map<string, Actor>;
let seen: string[];

const start = () => {
  const ports = new PortRegistry();
  ports.set(MEMORY, game.memory);
  overworld = createOverworld({ ports, locale: 'es' }, game.version, (map) => map === ROUTE1);
};
const run = (frames: number) => {
  for (let i = 0; i < frames; i++) {
    seen = overworld.show(friends);
    game.tick();
  }
};
/** A tu izquierda, que es hacia donde miras. */
const ana: Actor = { world: 'unova', mapId: ROUTE1, x: 786, y: 725, outdoors: true, facing: 'down', look: 'girl', pace: 'walk' };
const put = (change: Partial<Actor> = {}, frames = 8) => {
  friends = new Map([['ana', { ...ana, ...change }]]);
  run(frames);
};
const face = (facing: number) => game.w16(game.player.at + 0x18, facing);
const pressA = (frames = 12) => {
  game.pressA();
  run(frames);
};
const busy = () => game.r(EVENT) !== 0;

const play = (version = loadVersions()[0]) => {
  game = new FakeMap(version);
  game.enter(ROUTE1, 787, 725);
  face(2);
  friends = new Map();
  start();
};
beforeEach(() => play());

describe('hablar con un amigo', () => {
  test('con A delante, el juego se queda esperando con él hasta que se suelta', () => {
    put();
    expect(overworld.talk.listen()).toBe(true);
    pressA(200);
    expect(overworld.talk.peer).toBe('ana');
    expect(busy()).toBe(true);
    expect(game.said).toEqual([]);
    overworld.talk.cancel();
    expect(overworld.talk.peer).toBeNull();
    run(8);
    expect(busy()).toBe(false);
    expect(game.said).toEqual([{ script: 0, uid: 232 }]);
    pressA();
    expect(overworld.talk.peer).toBe('ana');
  });

  test('sin que nadie escuche no se espera: el guion vacío acaba solo', () => {
    put();
    pressA();
    expect(busy()).toBe(false);
    expect(overworld.talk.peer).toBeNull();
  });

  test('sin mapa todavía no se puede escuchar', () => {
    game.leave();
    expect(overworld.talk.listen()).toBe(false);
  });

  test('mientras, te mira y no se mueve de ahí, vaya donde vaya; al soltarlo, sí', () => {
    put();
    overworld.talk.listen();
    pressA();
    put({ x: 770, pace: 'bike' }, 20);
    expect(game.friends).toMatchObject([{ x: 786, z: 725, facing: 3, sprite: 4 }]);
    expect(seen).toEqual(['ana']);
    overworld.talk.cancel();
    run(20);
    expect(game.friends).toMatchObject([{ x: 770, sprite: 5 }]);
  });

  test('si se va de la sala, se suelta, y no se quita hasta que el juego acaba con él', () => {
    put();
    overworld.talk.listen();
    pressA();
    friends = new Map();
    run(1);
    expect(overworld.talk.peer).toBeNull();
    run(12); // el juego de mentira falla si habla alguien que ya no está
    expect(busy()).toBe(false);
    expect(game.friends).toEqual([]);
  });

  test('haciendo Surf sigue con su Pokémon mientras se habla', () => {
    put({ pace: 'surf' }, 12);
    overworld.talk.listen();
    pressA(30);
    expect(overworld.talk.peer).toBe('ana');
    expect(game.mounts).toHaveLength(1);
  });

  test('un estado guardado a medias, sin nadie que lo atienda, se suelta solo', () => {
    put();
    overworld.talk.listen();
    pressA();
    game.tick(80);
    expect(busy()).toBe(false);
  });

  test('y con otra sesión que lo atiende, se puede soltar', () => {
    put();
    overworld.talk.listen();
    pressA();
    start();
    overworld.talk.listen();
    run(2);
    expect(busy()).toBe(true);
    overworld.talk.cancel();
    run(8);
    expect(busy()).toBe(false);
  });

  test('con un personaje del juego no se toca nada', () => {
    game.put({ uid: 9, sprite: 40, x: 786, z: 725, script: 5 });
    overworld.talk.listen();
    run(4);
    pressA();
    expect(game.said).toEqual([{ script: 5, uid: 9 }]);
    expect(overworld.talk.peer).toBeNull();
  });

  test('si el amigo está encima de un personaje del juego, se habla con el del juego, también sin nadie escuchando', () => {
    put();
    game.put({ uid: 9, sprite: 40, x: 786, z: 725, script: 5 });
    pressA(30);
    expect(game.said).toEqual([
      { script: 0, uid: 232 },
      { script: 5, uid: 9 },
    ]);
    overworld.talk.listen();
    pressA(30);
    expect(game.said.slice(2)).toEqual([
      { script: 0, uid: 232 },
      { script: 5, uid: 9 },
    ]);
    expect(overworld.talk.peer).toBeNull();
  });

  test('un guion que no es de los de hablar no se abre', () => {
    put();
    game.put({ uid: 9, sprite: 40, x: 786, z: 725, script: 2000 });
    pressA(30);
    expect(game.said).toEqual([{ script: 0, uid: 232 }]);
  });
});

/** Con el juego acelerado, la app solo mira un fotograma de cada cinco: el guion vacío dura menos. */
const PHASES = [0, 1, 2, 3, 4];
const fast = (phase: number, speed = 5, frames = 100) => {
  game.pressA(speed + 1);
  for (let i = 0; i < frames; i++) {
    if (i % speed === phase) overworld.show(friends);
    game.tick();
  }
};

describe('con el juego acelerado', () => {
  test.each(loadVersions())('$id: los botones que se pulsan están donde dicen sus datos', (version) => {
    // El juego abre y acaba el guion entre dos avisos en alguna de estas fases: ahí solo quedan los botones.
    const missed = Array.from({ length: 10 }, (_, phase) => phase).filter((phase) => {
      play(version);
      put();
      overworld.talk.listen();
      fast(phase, 10);
      return overworld.talk.peer !== 'ana';
    });
    expect(missed).toEqual([]);
  });

  test.each([5, 10].flatMap((speed) => Array.from({ length: speed }, (_, phase) => [speed, phase])))(
    'a %i×, se habla con él caiga donde caiga el aviso (%i)',
    (speed, phase) => {
      put();
      overworld.talk.listen();
      fast(phase, speed);
      expect(overworld.talk.peer).toBe('ana');
      expect(busy()).toBe(true);
      overworld.talk.cancel();
      run(10);
      expect(busy()).toBe(false);
    },
  );

  test.each(PHASES)('y con el del juego que hay debajo (%i)', (phase) => {
    put();
    game.put({ uid: 9, sprite: 40, x: 786, z: 725, script: 5 });
    overworld.talk.listen();
    fast(phase);
    expect(game.said).toEqual([
      { script: 0, uid: 232 },
      { script: 5, uid: 9 },
    ]);
    expect(overworld.talk.peer).toBeNull();
  });

  test('sin tenerlo delante, la A no abre nada', () => {
    put({ y: 726 });
    overworld.talk.listen();
    fast(0);
    expect(overworld.talk.peer).toBeNull();
    expect(busy()).toBe(false);
  });

  test('ni a otra altura: cuenta dónde está, no lo que diga su casilla', () => {
    put();
    overworld.talk.listen();
    game.w(game.friends[0].at + 0x48, 2 * 0x10000);
    fast(0);
    expect(overworld.talk.peer).toBeNull();
  });

  test('a mitad de un paso, tampoco', () => {
    put();
    overworld.talk.listen();
    game.w(game.player.at + 0x44, 787.8 * 0x10000);
    fast(0);
    expect(overworld.talk.peer).toBeNull();
  });

  test('la A que cierra un diálogo no abre otro', () => {
    put();
    overworld.talk.listen();
    game.event(true);
    run(2);
    game.holdA(true);
    game.event(false);
    run(20);
    expect(overworld.talk.peer).toBeNull();
  });
});

test('lo que contesta el juego solo se pone en marcha si es el evento que se le ha pedido', () => {
  put();
  overworld.talk.listen();
  game.talkGives = () => game.player.at; // como si un estado cargado trajera la respuesta de otra llamada
  fast(1);
  expect(busy()).toBe(false);
});

test('mientras acaba el guion de quien se ha ido, quien llega no se queda con su personaje', () => {
  put();
  overworld.talk.listen();
  pressA();
  friends = new Map([['eva', { ...ana, x: 780 }]]);
  overworld.show(friends);
  expect(game.friends).toHaveLength(1);
  expect(overworld.where().friends.has('eva')).toBe(false);
  run(30);
  expect(game.friends).toMatchObject([{ uid: 233, x: 780 }]);
});

describe('hablar donde no hay casillas', () => {
  const exact = (x: number, y: number, height = 0): Partial<Actor> => ({ mapId: CITY, outdoors: false, x: x >> 4, y: y >> 4, exact: { x, y, height } });
  beforeEach(() => {
    game = new FakeMap();
    game.enter(CITY, 66, 60, { kind: 1 }); // en 1064, 968, y la cámara mira hacia arriba
    face(0);
    start();
  });
  const talkTo = (where: Partial<Actor>) => {
    put(where, 20);
    overworld.talk.listen();
    pressA(20);
    return overworld.talk.peer;
  };

  /** Hasta que el motor pide al juego que cree el evento. */
  const asked = () => {
    put(exact(1066, 952), 20);
    overworld.talk.listen();
    game.pressA();
    for (let i = 0; i < 20 && !overworld.live!.caller.running(); i++) {
      overworld.show(friends);
      if (!overworld.live!.caller.running()) game.tick();
    }
    expect(overworld.live!.caller.running()).toBe(true);
    game.tick();
  };

  test('nadie más llama al juego hasta que se recoge su evento', () => {
    asked();
    const call = { func: CODE.heal, args: [0] };
    expect(overworld.live!.caller.start(game.r(game.player.at + 0x84), call)).toBe(false);
    run(1);
    expect(busy()).toBe(true);
    expect(overworld.live!.caller.start(game.r(game.player.at + 0x84), call)).toBe(true);
  });

  test('delante, aunque el juego no lo encuentre', () => {
    expect(talkTo(exact(1066, 952))).toBe('ana');
    expect(busy()).toBe(true);
    overworld.talk.cancel();
    run(10);
    expect(busy()).toBe(false);
  });

  test.each(PHASES)('y con el juego acelerado (%i)', (phase) => {
    put(exact(1066, 952), 20);
    overworld.talk.listen();
    fast(phase);
    expect(overworld.talk.peer).toBe('ana');
  });

  test.each([
    ['detrás', exact(1064, 984)],
    ['a un lado', exact(1080, 966)],
    ['lejos', exact(1064, 930)],
    ['en otro piso', exact(1064, 952, 40)],
  ])('%s, no', (_, where) => {
    expect(talkTo(where)).toBeNull();
    expect(busy()).toBe(false);
  });

  test('delante es según la cámara: si gira, cambia', () => {
    const camera = 0x02301000;
    const [x, , z] = game.player.position.map((v) => v * 0x10000);
    game.w(camera + 0x20, x - 0x1b845d);
    game.w(camera + 0x28, z);
    expect(talkTo(exact(1080, 968))).toBe('ana');
  });

  test('si el juego ya ha encontrado algo, manda él', () => {
    put(exact(1066, 952), 20);
    overworld.talk.listen();
    game.pressA();
    run(2);
    game.w(EVENT, 0x02299000);
    run(10);
    expect(overworld.talk.peer).toBeNull();
    expect(game.r(EVENT)).toBe(0x02299000);
  });
});
