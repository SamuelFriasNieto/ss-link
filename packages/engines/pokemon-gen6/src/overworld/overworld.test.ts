import type { Unavailable } from '@ss-link/core';
import type { Actor } from '@ss-link/family-pokemon';
import { beforeEach, describe, expect, test } from 'vitest';
import { texts } from '../texts';
import { BLOCK, FakeMap } from '../test/fake-map';
import { loadVersions } from '../versions';
import { createOverworld, type MapSupport } from './overworld';

const [ROUTE2, SANTALUNE, OTHER_ROUTE, HOUSE] = [259, 8, 262, 54];
const AREAS: Record<number, number> = { [ROUTE2]: 2, [SANTALUNE]: 2, [OTHER_ROUTE]: 5 };
const support: MapSupport = { block: BLOCK, area: (map) => AREAS[map] ?? null };

let game: FakeMap;
let overworld: ReturnType<typeof createOverworld>;
let friends: Map<string, Actor>;
let seen: string[];

const start = (given: MapSupport | null | undefined = support) => {
  overworld = createOverworld({ memory: game.memory, region: 'main', version: loadVersions()[0], texts: texts.es }, () => given);
};
const run = (frames: number) => {
  for (let i = 0; i < frames; i++) {
    seen = overworld.show(friends);
    game.tick();
  }
};
const HEIGHT = 131; // 147 unidades, en dieciseisavos de casilla
const exact = (x: number, y: number) => ({ x: x * 16 + 8, y: y * 16 + 8, height: HEIGHT });
const actor = (x: number, y: number, change: Partial<Actor> = {}): Actor => ({
  world: 'kalos',
  mapId: ROUTE2,
  x,
  y,
  outdoors: true,
  area: 2,
  facing: 'down',
  look: 'girl',
  pace: 'walk',
  exact: exact(x, y),
  ...change,
});
const put = (change: Partial<Actor> = {}, frames = 8) => {
  const { x = 457, y = 467 } = change;
  friends = new Map([['ana', actor(x, y, change)]]);
  run(frames);
};
const centre = (x: number, z: number) => [x * 18 + 9, HEIGHT * 1.125, z * 18 + 9];

beforeEach(() => {
  game = new FakeMap();
  friends = new Map();
  start();
});

describe('self: cómo se te ve', () => {
  test('mapa, casilla, exteriores, hacia dónde miras, aspecto y altura', () => {
    expect(overworld.self()).toEqual({
      world: 'kalos',
      mapId: ROUTE2,
      x: 459,
      y: 467,
      outdoors: true,
      area: 2,
      facing: 'down',
      look: 'boy',
      pace: 'walk',
      exact: exact(459, 467),
    });
    game.look(1);
    game.facing(2);
    expect(overworld.self()).toMatchObject({ look: 'girl', facing: 'left' });
  });

  test('en un interior, sin exteriores', () => {
    game.enter({ map: HOUSE, x: 9, y: 7 });
    const me = overworld.self();
    expect(me).toMatchObject({ mapId: HOUSE, outdoors: false });
    expect(me).not.toHaveProperty('area');
  });

  test('a pie, por casillas: a medio paso, el centro de la que pisa, para no mandar uno por fotograma', () => {
    game.at(459 * 18 + 12.5, 147, 467 * 18 + 9);
    expect(overworld.self()).toMatchObject({ x: 459, y: 467, exact: exact(459, 467) });
  });

  test('donde no hay casillas, o sobre ruedas, el sitio exacto', () => {
    game.at(459 * 18 + 12.5, 147, 467 * 18 + 4);
    expect(overworld.self()).toMatchObject({ x: 459, y: 467, exact: { x: 459 * 16 + 11, y: 467 * 16 + 3, height: HEIGHT } });
    game.form(2);
    game.at(459 * 18 + 12.5, 147, 467 * 18 + 9);
    expect(overworld.self()).toMatchObject({ pace: 'skate', exact: { x: 459 * 16 + 11, y: 467 * 16 + 8 } });
  });

  test('corriendo, hasta que vuelve a andar: al pararse, los demás aún tienen que verle llegar', () => {
    game.running(true);
    expect(overworld.self()).toMatchObject({ pace: 'run' });
    game.running(false);
    expect(overworld.self()).toMatchObject({ pace: 'run' });
    game.at(459 * 18 + 12.5, 147, 467 * 18 + 9);
    expect(overworld.self()).toMatchObject({ pace: 'walk' });
  });

  test('en bici, en patines, con Surf y montado; en lo que no se conoce, no se te dibuja', () => {
    for (const [form, pace] of [
      [1, 'bike'],
      [2, 'skate'],
      [3, 'surf'],
      [5, 'ride'],
      [6, 'ride'],
    ] as const) {
      game.form(form);
      expect(overworld.self()).toMatchObject({ pace });
    }
    for (const form of [4, 7]) {
      game.form(form);
      expect(overworld.self()).toBe('hidden');
    }
  });

  test.each([
    [4, 'up'],
    [5, 'up'],
    [6, 'down'],
    [7, 'down'],
  ] as const)('en diagonal (%i), el lado más cercano y el sitio exacto', (facing, side) => {
    game.facing(facing);
    game.at(459 * 18 + 12.5, 147, 467 * 18 + 9);
    expect(overworld.self()).toMatchObject({ facing: side, exact: { x: 459 * 16 + 11, y: 467 * 16 + 8 } });
  });

  test('en las calles de Luminalia, hacia dónde mira en el mapa y no en su raíl, y el sitio exacto', () => {
    game.at(459 * 18 + 12.5, 147, 467 * 18 + 9);
    game.rails(1, 0); // su «abajo» es la derecha del mapa
    for (const [facing, side] of [
      [1, 'right'],
      [0, 'left'],
      [3, 'up'],
      [2, 'down'],
    ] as const) {
      game.facing(facing);
      expect(overworld.self()).toMatchObject({ facing: side, pace: 'walk', exact: { x: 459 * 16 + 11, y: 467 * 16 + 8 } });
    }
  });

  test('con otro modelo un momento, sigue con el aspecto que tenía; sin haberlo visto nunca, no se te dibuja', () => {
    game.look(77);
    expect(overworld.self()).toBe('hidden');
    game.look(1);
    overworld.self();
    game.look(77);
    expect(overworld.self()).toMatchObject({ look: 'girl' });
  });

  test('sin mapa (un combate, el título, una puerta) está ausente', () => {
    game.noPlayer();
    expect(overworld.self()).toBe('away');
    game.enter({ map: ROUTE2, x: 1, y: 1 });
    game.modules();
    expect(overworld.self()).toBe('away');
    game.reset();
    expect(overworld.self()).toBe('away');
  });

  test('en otro programa, o con otra ROM, se dice que no se sabe leer, y no se toca nada', () => {
    start(null);
    expect((overworld.self() as Unavailable).reason).toBe(texts.es.cannotRead);
    start();
    game.otherProgram();
    put();
    expect((overworld.self() as Unavailable).reason).toBe(texts.es.cannotRead);
    expect(game.created).toBe(0);
  });

  test('mientras se lee la ROM, todavía no hay mapa', () => {
    overworld = createOverworld({ memory: game.memory, region: 'main', version: loadVersions()[0], texts: texts.es }, () => undefined);
    expect(overworld.self()).toBe('away');
    put();
    expect(game.created).toBe(0);
  });

  test('si el juego no tiene las funciones que se buscan, tampoco se puede', () => {
    game.w32(0x003d_45dc, 0);
    put();
    expect((overworld.self() as Unavailable).reason).toBe(texts.es.cannotRead);
    expect(game.friends).toEqual([]);
  });
});

describe('show: los amigos', () => {
  test('aparece donde está, con su aspecto, sin chocar y fuera de la partida desde que existe', () => {
    put();
    expect(game.friends).toMatchObject([{ id: 0x8000, zone: ROUTE2, model: 148, position: centre(457, 467), facing: 1, saved: false, collides: false }]);
    expect(seen).toEqual(['ana']);
    put({ look: 'boy' });
    expect(game.friends).toMatchObject([{ model: 147 }]);
  });

  test('sin nadie a quien enseñar, no se cambia nada del juego', () => {
    const before = game.bytes(0x0053_b000, 0x1000);
    run(5);
    expect(game.bytes(0x0053_b000, 0x1000)).toEqual(before);
    expect(game.memory.read('main', { address: 0x0f00_0000, length: 4 })).toBeNull();
  });

  test('anda una casilla a paso constante, mirando hacia donde va, y se para', () => {
    put();
    friends = new Map([['ana', actor(458, 467, { facing: 'right' })]]);
    run(7);
    const [
      {
        position: [x],
        facing,
        action,
      },
    ] = game.friends;
    expect(x).toBeGreaterThan(457 * 18 + 9 + 6);
    expect(x).toBeLessThan(458 * 18 + 9 - 6);
    expect({ facing, action }).toEqual({ facing: 3, action: 26 });
    expect(game.animated.at(-1)).toEqual([26, 2]); // a la animación, la dirección se le dice al revés
    run(30);
    expect(game.friends).toMatchObject([{ position: centre(458, 467), facing: 3, action: 1 }]); // con la 0 se queda a medio paso
    expect(game.created).toBe(1);
  });

  test('al andar, la animación se repite al acabar; quieto, no se le pide nada más', () => {
    put();
    friends = new Map([['ana', actor(459, 467)]]);
    run(4);
    const first = game.animated.length;
    game.finish();
    run(1);
    expect(game.animated).toHaveLength(first + 1);
    run(40);
    const [animated, placed] = [game.animated.length, game.placed];
    run(10);
    expect([game.animated.length, game.placed]).toEqual([animated, placed]);
  });

  test('al cambiar de casilla, el juego mira el suelo de la nueva: en la hierba alta no hay sombra', () => {
    put();
    put({ x: 459 }, 60);
    expect(game.friends).toMatchObject([{ tile: [459, 467], ground: [459, 467] }]);
    expect(game.shaded).toBe(2); // una por casilla, no por fotograma
  });

  test('su sombra se inclina con el suelo que pisa, no con el de donde nació', () => {
    const [flat, stairs] = [
      [0, 1, 0],
      [0, 0.5, 0.5],
    ];
    game.slope = (x, z) => (x < 458 * 18 && z < 468 * 18 ? stairs : flat);
    put();
    expect(game.friends[0].up).toEqual(stairs);
    put({ x: 459 }, 60);
    expect(game.friends[0].up).toEqual(flat);
  });

  test.each([
    ['run', 27],
    ['skate', 27],
    ['bike', 27],
    ['ride', 27],
  ] as const)('con paso `%s`, corre', (pace, action) => {
    put();
    friends = new Map([['ana', actor(459, 467, { pace })]]);
    run(3);
    expect(game.friends[0].action).toBe(action);
  });

  test('haciendo Surf va con medio cuerpo en el agua: nada al moverse y se queda quieto al parar', () => {
    put({ pace: 'surf' });
    const [x, y, z] = centre(457, 467);
    expect(game.friends).toMatchObject([{ position: [x, y - 12, z], action: 1 }]);
    put({ pace: 'surf', x: 460 }, 5);
    expect(game.friends[0].action).toBe(27);
    run(40);
    expect(game.friends).toMatchObject([{ position: [x + 54, y - 12, z], action: 1 }]);
  });

  test.each([
    [-1, -1, 4],
    [1, -1, 5],
    [-1, 1, 6],
    [1, 1, 7],
  ] as const)('en diagonal (%i, %i) mira en diagonal, y así se queda al parar', (dx, dz, facing) => {
    put({ pace: 'skate' });
    put({ pace: 'skate', x: 457 + dx, y: 467 + dz, facing: dz < 0 ? 'up' : 'down' }, 4);
    expect(game.friends[0].facing).toBe(facing);
    expect(game.animated.at(-1)).toEqual([27, 11 - facing]); // la contraria
    run(40);
    expect(game.friends).toMatchObject([{ facing, action: 1 }]);
    put({ pace: 'skate', x: 457 + dx, y: 467 + dz, facing: dz < 0 ? 'down' : 'up' });
    expect(game.friends[0].facing).toBe(dz < 0 ? 1 : 0); // se ha vuelto
  });

  test('en las calles de Luminalia se anda el doble de deprisa', () => {
    const after = (frames: number) => {
      put({}, 8);
      put({ x: 458 }, frames);
      return game.friends[0].position[0] - (457 * 18 + 9);
    };
    const usual = after(4);
    game.enter({ map: ROUTE2, x: 459, y: 467 });
    game.rails(0, 1);
    expect(after(4)).toBeCloseTo(usual * 2);
  });

  test('a muchas casillas aparece allí de golpe, siendo el mismo; y se quita en cuanto se va', () => {
    put();
    put({ x: 440 }, 3);
    expect(game.friends).toMatchObject([{ position: centre(440, 467) }]);
    expect(game.created).toBe(1);
    friends.clear();
    run(3);
    expect([game.friends, seen]).toEqual([[], []]);
    expect(game.characters).toHaveLength(2); // los del juego, ni tocarlos
  });

  test('se ve a quien está en otra zona de los mismos exteriores, si está cerca', () => {
    put({ mapId: SANTALUNE, x: 465 });
    expect(game.friends).toMatchObject([{ position: centre(465, 467) }]);
  });

  test.each([
    ['en otros exteriores con las mismas coordenadas', { mapId: OTHER_ROUTE, area: 5 }],
    ['en otra zona, pero lejos', { mapId: SANTALUNE, x: 500 }],
    ['en una casa', { mapId: HOUSE, outdoors: false, area: undefined }],
    ['en otro mundo', { world: 'unova' }],
    ['a una distancia absurda', { x: 60000 }],
  ] satisfies [string, Partial<Actor>][])('no se ve a quien está %s', (_, change) => {
    put(change);
    expect(game.friends).toEqual([]);
  });

  test('sin sitio exacto, en su casilla y a tu altura', () => {
    put({ exact: undefined });
    expect(game.friends).toMatchObject([{ position: [457 * 18 + 9, 147, 467 * 18 + 9] }]);
  });

  test('caben siete, cada uno el suyo; el octavo, no', () => {
    friends = new Map(Array.from({ length: 8 }, (_, i) => [`p${i}`, actor(450 + i, 470)]));
    run(40);
    expect(game.friends.map((f) => f.position[0]).sort()).toEqual(Array.from({ length: 7 }, (_, i) => (450 + i) * 18 + 9).sort());
    expect(new Set(game.friends.map((f) => f.id)).size).toBe(7);
    friends.delete('p2');
    run(40);
    expect(game.friends.map((f) => f.position[0])).toContain(457 * 18 + 9);
  });

  test('deja siempre seis huecos al juego', () => {
    game.enter({ map: ROUTE2, x: 459, y: 467 }, 24); // con el jugador, 25 de 32
    friends = new Map(Array.from({ length: 4 }, (_, i) => [`p${i}`, actor(450 + i, 470)]));
    run(200);
    expect(game.friends).toHaveLength(1);
  });

  test('sin memoria libre para otro modelo no se crea; en cuanto la hay, sí', () => {
    game.heaps(100_000, 700_000);
    put({}, 100);
    expect(game.created).toBe(0);
    game.heaps(900_000, 100_000);
    run(100);
    expect(game.created).toBe(0);
    game.heaps(900_000, 700_000);
    run(100);
    expect(game.created).toBe(1);
  });

  test('no se crea a nadie mientras el jugador no puede moverse; a los que ya están se les sigue moviendo', () => {
    game.event(true);
    put({}, 20);
    expect(game.created).toBe(0);
    game.event(false);
    run(8);
    game.event(true);
    put({ x: 458 }, 30);
    expect(game.friends).toMatchObject([{ position: centre(458, 467) }]);
  });

  test('mientras el juego carga su modelo no se le mueve ni cuenta como visto', () => {
    game.slowModels = true;
    put({}, 20);
    expect([game.created, game.placed, seen]).toEqual([1, 0, []]);
    game.modelsReady();
    run(3);
    expect(seen).toEqual(['ana']);
  });

  test('al pasar andando a otra zona siguen donde estaban', () => {
    put();
    game.cross({ map: SANTALUNE, x: 459, y: 460 });
    run(8);
    expect([game.created, game.friends.length, seen]).toEqual([1, 1, ['ana']]);
  });

  test('a quien queda fuera de la pantalla no se le toca', () => {
    put();
    for (let i = 0; i < 10; i++) {
      game.cull();
      run(20);
    }
    expect([game.created, seen]).toEqual([1, ['ana']]);
  });

  test('por una puerta el juego los quita a todos: vuelven', () => {
    put();
    game.enter({ map: SANTALUNE, x: 459, y: 460 });
    run(8);
    expect(game.friends).toMatchObject([{ zone: SANTALUNE, position: centre(457, 467) }]);
    expect(game.friends).toHaveLength(1);
  });

  test('al volver de un combate el juego los conserva, pero no carga sus modelos: se hacen de nuevo', () => {
    put();
    game.modules();
    run(3);
    expect(seen).toEqual([]);
    game.modules('DllField');
    game.undress();
    run(1);
    expect(seen).toEqual([]); // está, pero no se ve
    run(8);
    expect([game.created, game.friends.length, seen]).toEqual([2, 1, ['ana']]);
    expect(game.friends[0].drawn).toBe(true);
  });

  test('al recién creado se le da un rato para que llegue su modelo', () => {
    put({}, 3);
    game.undress();
    run(20);
    expect([game.created, seen]).toEqual([1, []]);
    run(100);
    expect([game.created, seen]).toEqual([2, ['ana']]);
  });

  test('uno nuestro que entraría en la partida se quita, y vuelve con su marca', () => {
    put();
    game.w32(game.friends[0].at + 8, 0);
    run(8);
    expect(game.friends).toMatchObject([{ saved: false }]);
    expect(game.created).toBe(2);
  });

  test('un estado guardado que los tiene dentro se limpia, aunque la app acabe de abrirse', () => {
    put();
    const back = game.save();
    friends.clear();
    run(5);
    back();
    start();
    run(5);
    expect(game.friends).toEqual([]);
  });

  test('al volver a un estado de antes, se pide otra vez la memoria y aparece', () => {
    const back = game.save();
    put();
    back();
    run(10);
    expect(game.friends).toHaveLength(1);
    expect(seen).toEqual(['ana']);
  });
});

describe('la ropa de cada uno (#582)', () => {
  const [GIRL, BOY] = ['403c2402002013034105200000000000', '4864090101cb08034100000000000000'];
  /** Otra ropa, cambiando la prenda de arriba. */
  const other = (outfit: string, n: number) => `${outfit.slice(0, 8)}${n.toString(16).padStart(2, '0')}${outfit.slice(10)}`;
  const crowd = (count: number) =>
    new Map(
      Array.from({ length: count }, (_, i): [string, Actor] => [
        `p${i}`,
        actor(450 + i, 470, i % 2 ? { look: 'boy', outfit: other(BOY, i) } : { outfit: other(GIRL, i) }),
      ]),
    );
  const outfits = () => game.friends.map((c) => c.outfit);

  test('la tuya viaja como la guarda la partida; una piel que el juego no conoce, no', () => {
    expect(overworld.self()).not.toHaveProperty('outfit');
    game.wear(BOY);
    expect(overworld.self()).toMatchObject({ outfit: BOY });
    game.wear(`08${BOY.slice(2)}`);
    expect(overworld.self()).not.toHaveProperty('outfit');
  });

  test.each([
    ['girl', 1, GIRL],
    ['boy', 2, BOY],
  ] as const)('un amigo (%s) aparece con la suya puesta, y no antes de que esté cargada', (look, model, outfit) => {
    put({ look, outfit }, 10);
    expect([game.friends, seen]).toEqual([[], []]);
    run(20);
    expect(game.friends).toMatchObject([{ model, outfit, saved: false, collides: false, position: centre(457, 467) }]);
    expect(seen).toEqual(['ana']);
    expect(game.outfits).toEqual({ loaded: 1, half: 0, taken: 0 });
    run(200);
    expect([game.created, game.loaded]).toEqual([1, 1]);
  });

  test('anda igual que los demás', () => {
    put({ outfit: GIRL }, 40);
    put({ outfit: GIRL, x: 458 }, 40);
    expect(game.friends).toMatchObject([{ outfit: GIRL, position: centre(458, 467) }]);
    expect(game.created).toBe(1);
  });

  test('con una piel que el juego no conoce, el aspecto de siempre', () => {
    put({ outfit: `00${GIRL.slice(2)}` });
    expect(game.friends).toMatchObject([{ model: 148, outfit: null }]);
    expect(game.loaded).toBe(0);
  });

  test('dos con la misma comparten sus piezas, y se sueltan cuando se van los dos', () => {
    friends = new Map([
      ['ana', actor(457, 467, { outfit: GIRL })],
      ['bea', actor(458, 467, { outfit: GIRL })],
    ]);
    run(40);
    expect([outfits(), game.loaded]).toEqual([[GIRL, GIRL], 1]);
    friends.delete('ana');
    run(200);
    expect([outfits(), game.released]).toEqual([[GIRL], 0]);
    friends.clear();
    run(20);
    expect([outfits(), game.released]).toEqual([[], 0]); // aún la usa el juego
    run(100);
    expect([game.released, game.outfits.loaded]).toEqual([1, 0]);
  });

  test('si se cambia de ropa, se le ve con la nueva, y la otra se suelta', () => {
    put({ outfit: GIRL }, 40);
    put({ outfit: other(GIRL, 9) }, 200);
    expect([outfits(), game.outfits, game.released]).toEqual([[other(GIRL, 9)], { loaded: 1, half: 0, taken: 0 }, 1]);
  });

  test('siete distintas, si caben', () => {
    friends = crowd(7);
    run(200);
    expect(outfits().sort()).toEqual([...crowd(7).values()].map((a) => a.outfit).sort());
  });

  test.each([
    ['general', 540 * 1024 + 3 * 60 * 1024, 5_000_000],
    ['de los gráficos', 3_000_000, (880 + 850 + 3 * 500) * 1024],
  ])('si no caben todas (en el montón %s), los demás salen con el aspecto de siempre, y los vestidos siguen vestidos', (_, general, graphics) => {
    game.spare(general, graphics);
    friends = crowd(7);
    run(300);
    const dressed = outfits().filter(Boolean);
    expect(game.friends).toHaveLength(7);
    expect(dressed.length).toBeGreaterThanOrEqual(2);
    expect(dressed.length).toBeLessThan(7);
    const [created, loaded] = [game.created, game.loaded];
    run(300);
    expect([game.created, game.loaded]).toEqual([created, loaded]);
  });

  test('sin sitio para ninguna, el de siempre; y al volver a entrar en un mapa se intenta otra vez', () => {
    game.spare(400_000, 5_000_000);
    put({ outfit: GIRL }, 60);
    expect([game.friends[0].model, game.loaded]).toEqual([148, 0]);
    game.enter({ map: ROUTE2, x: 459, y: 467 });
    game.spare(3_000_000, 5_000_000);
    game.modules();
    run(1);
    game.modules('DllField');
    run(60);
    expect(outfits()).toEqual([GIRL]);
  });

  /** Entra otra vez en el mapa con eso libre, y dice a cuántos se ha vestido. */
  const dressedWith = (general: number, graphics: number, holes = 0) => {
    game.modules();
    run(1);
    game.modules('DllField');
    game.enter({ map: ROUTE2, x: 459, y: 467 });
    game.spare(general, graphics);
    if (holes) game.holes(holes, 0);
    friends = crowd(3);
    run(300);
    return outfits().filter(Boolean).length;
  };

  test('la ropa va también a los huecos que dejan otras cosas, pero el margen tiene que quedar en un solo trozo', () => {
    expect(dressedWith(601 * 1024, 5_000_000)).toBe(1);
    expect(dressedWith(601 * 1024, 5_000_000, 300 * 1024)).toBe(3);
    expect(dressedWith(539 * 1024, 5_000_000, 300 * 1024)).toBe(0);
  });

  test('el modelo de la chica solo se paga una vez mientras dure el mapa: si vuelve, cabe donde la primera no', () => {
    const room = (880 + 500 + 850) * 1024;
    game.spare(3_000_000, room);
    put({ outfit: GIRL }, 60);
    expect(outfits()).toEqual([GIRL]);
    friends.clear();
    run(150);
    game.cross({ map: SANTALUNE, x: 459, y: 460 });
    put({ outfit: GIRL, mapId: SANTALUNE }, 60);
    expect(outfits()).toEqual([GIRL]);
    expect(dressedWith(3_000_000, room - 1024)).toBe(1); // en otro mapa, otra vez: solo cabe el chico
    expect(game.friends.find((c) => c.outfit)?.model).toBe(2);
  });

  test('con una jugadora, el que se paga la primera vez es el del chico', () => {
    game.look(1);
    game.spare(3_000_000, (880 + 500 + 849) * 1024);
    put({ look: 'boy', outfit: BOY }, 60);
    expect(game.friends).toMatchObject([{ model: 147 }]);
    put({ look: 'girl', outfit: GIRL }, 100);
    expect(outfits()).toEqual([GIRL]);
  });

  // Un test por cada cantidad de memoria: todas en uno pasaban de los 5 s en la integración continua.
  test.each(Array.from({ length: 11 }, (_, i) => 900 + 300 * i))(
    'siempre queda sitio para los que van sin vestir, y después de ellos, para el juego (con %i KB)',
    (graphics) => {
      dressedWith(3_000_000, graphics * 1024);
      friends = crowd(7);
      run(300);
      expect(game.friends).toHaveLength(7);
      expect(game.room[1]).toBeGreaterThanOrEqual(380 * 1024);
    },
  );

  test('sin memoria para el modelo de siempre no se crea a nadie: el juego se pararía', () => {
    game.spare(3_000_000, 240 * 1024);
    put({}, 100);
    expect(game.created).toBe(0);
  });

  test('justo después de quitar a unos no se sabe si caben otros: el juego tarda en devolver su memoria', () => {
    game.slowMemory = 20;
    game.spare(601 * 1024, 5_000_000);
    put({ outfit: GIRL }, 60);
    put({ outfit: GIRL, mapId: SANTALUNE, x: 500 }, 3);
    expect(game.friends).toEqual([]);
    put({ outfit: GIRL }, 150);
    expect(outfits()).toEqual([GIRL]);
  });

  test('ir y volver muchas veces a un estado de antes no hace que se deje de intentar', () => {
    const back = game.save();
    for (let i = 0; i < 6; i++) {
      put({ outfit: GIRL }, 3);
      back();
      friends.clear();
      run(100);
    }
    put({ outfit: GIRL }, 60);
    expect(outfits()).toEqual([GIRL]);
  });

  test('la ropa que trae un estado guardado y ya no lleva nadie se suelta, también con la app recién abierta', () => {
    friends = crowd(3);
    run(100);
    const back = game.save();
    friends.clear();
    run(150);
    expect(game.outfits.loaded).toBe(0);
    back();
    run(150);
    expect([game.friends.length, game.outfits.loaded]).toEqual([0, 0]);

    back();
    start();
    run(150);
    expect([game.friends.length, game.outfits.loaded]).toEqual([0, 0]);
  });

  test('la ropa que ya estaba en un estado y alguien lleva se suelta cuando se va', () => {
    put({ outfit: GIRL }, 60);
    start();
    run(60);
    expect(outfits()).toEqual([GIRL]);
    friends.clear();
    run(150);
    expect(game.outfits.loaded).toBe(0);
  });

  test('tras un estado de cuando el modelo de la chica no estaba cargado, se vuelve a contar lo que gasta', () => {
    put({ look: 'boy', outfit: BOY }, 60);
    const back = game.save();
    put({ outfit: GIRL }, 60);
    expect(outfits()).toEqual([GIRL]);
    back();
    // Al chico le sobra sitio; a ella, con su modelo, no le llega.
    game.spare(3_000_000, 1500 * 1024);
    put({ outfit: GIRL }, 200);
    expect(outfits()).toEqual([null]);
  });

  test('a quien no cupo se le vuelve a mirar tras un estado de cuando había sitio', () => {
    const back = game.save();
    game.spare(3_000_000, 900 * 1024);
    put({ outfit: GIRL }, 100);
    expect(outfits()).toEqual([null]);
    back();
    run(100);
    expect(outfits()).toEqual([GIRL]);
  });

  test('al volver de un combate se carga otra vez, y se le ve como iba', () => {
    friends = crowd(3);
    run(100);
    game.modules();
    run(3);
    game.modules('DllField');
    game.strip();
    run(1);
    expect(seen).toEqual([]);
    run(200);
    expect([outfits().sort(), seen.length, game.outfits]).toEqual([[...crowd(3).values()].map((a) => a.outfit).sort(), 3, { loaded: 3, half: 0, taken: 0 }]);
  });

  test('y mientras carga siguen en el mapa, aunque tarde: no se les quita hasta que está', () => {
    friends = crowd(3);
    run(100);
    game.loadFrames = 100;
    game.strip();
    run(90);
    expect([game.created, game.friends.length, seen]).toEqual([3, 3, []]);
    run(200);
    expect([game.created, seen.length]).toEqual([6, 3]);
  });

  test('por una puerta se empieza de cero', () => {
    put({ outfit: GIRL }, 40);
    game.enter({ map: SANTALUNE, x: 459, y: 460 });
    run(150);
    expect([outfits(), game.outfits.loaded]).toEqual([[GIRL], 1]);
  });

  test('mientras el jugador se cambia no se carga nada', () => {
    game.playerOutfit(2);
    put({ outfit: GIRL }, 60);
    expect(game.loaded).toBe(0);
    game.playerOutfit(3);
    run(60);
    expect(outfits()).toEqual([GIRL]);
  });

  test('si no llega a cargar nunca, acaba saliendo con el aspecto de siempre', () => {
    game.loadFrames = Infinity;
    put({ outfit: GIRL }, 800);
    expect(game.friends).toMatchObject([{ model: 148 }]);
  });

  test('un estado guardado a media carga: al jugador se le devuelve su hueco, y el amigo aparece', () => {
    put({ outfit: GIRL }, 8);
    expect(game.outfits).toEqual({ loaded: 0, half: 1, taken: 1 });
    const back = game.save();
    run(40);
    back();
    game.finishLoads();
    start();
    run(60);
    expect([game.outfits.taken, outfits()]).toEqual([0, [GIRL]]);
  });

  test.each([
    ['el programa', 0x0046_e834],
    ['la pieza del mapa', 0x006a_5400],
  ])('si a %s le falta alguna función, se les ve como siempre', (_, at) => {
    game.w32(at, 0);
    put({ outfit: GIRL }, 20);
    expect([game.friends[0].model, game.loaded, seen]).toEqual([148, 0, ['ana']]);
  });
});

describe('talk: hablar con un amigo', () => {
  /** Pulsa la A unos fotogramas y la suelta. */
  const press = (frames = 6) => {
    game.pad(1);
    run(3);
    game.pad(0);
    run(frames);
  };
  /** Un amigo justo debajo del jugador, que mira hacia él. */
  const meet = (change: Partial<Actor> = {}) => {
    put({ x: 459, y: 468, ...change });
    overworld.talk.listen();
  };
  const opened = () => game.currentEvent !== 0;

  test('con la A ante un amigo se abre: el jugador queda parado hasta que se cancela', () => {
    meet();
    expect([overworld.talk.peer, opened()]).toEqual([null, false]);
    press();
    expect([overworld.talk.peer, opened()]).toEqual(['ana', true]);
    run(300);
    expect([overworld.talk.peer, opened()]).toEqual(['ana', true]);
    overworld.talk.cancel();
    expect(overworld.talk.peer).toBeNull();
    run(3);
    expect(opened()).toBe(false);
    press();
    expect(overworld.talk.peer).toBe('ana'); // y otra vez
  });

  test('sin nadie escuchando, no hace nada', () => {
    put({ x: 459, y: 468 });
    press();
    expect([overworld.talk.peer, opened()]).toEqual([null, false]);
  });

  test('con la A ya pulsada de antes, tampoco: hay que pulsarla', () => {
    game.pad(1);
    meet();
    run(20);
    expect(overworld.talk.peer).toBeNull();
  });

  test.each([
    ['detrás', { y: 466 }],
    ['a dos casillas', { y: 469 }],
    ['al lado', { x: 460, y: 467 }],
    ['en otro piso', { exact: { ...exact(459, 468), height: HEIGHT + 32 } }],
  ] satisfies [string, Partial<Actor>][])('no con quien está %s', (_, change) => {
    meet(change);
    press();
    expect([overworld.talk.peer, opened()]).toEqual([null, false]);
  });

  test('si el juego abre algo suyo con esa A, es suyo', () => {
    meet();
    game.pad(1);
    run(2);
    game.event(true);
    run(10);
    game.event(false);
    run(10);
    expect([overworld.talk.peer, opened()]).toEqual([null, false]);
  });

  test('la A que cierra algo del juego no abre nada', () => {
    meet();
    game.event(true);
    run(2);
    game.pad(1);
    run(1);
    game.event(false);
    run(10);
    expect(overworld.talk.peer).toBeNull();
  });

  test('andando o montado, no', () => {
    meet();
    game.pad(1);
    run(1);
    game.at(459 * 18 + 9, 147, 467 * 18 + 10);
    run(10);
    expect(overworld.talk.peer).toBeNull();
    game.pad(0);
    run(1);
    game.at(459 * 18 + 9, 147, 467 * 18 + 9);
    game.form(5);
    press();
    expect(overworld.talk.peer).toBeNull();
  });

  test('en las calles de Luminalia, delante es según el mapa', () => {
    put({ x: 460, y: 467 });
    overworld.talk.listen();
    game.rails(1, 0);
    press();
    expect(overworld.talk.peer).toBe('ana');
  });

  test('si el amigo se va, se suelta', () => {
    meet();
    press();
    friends.clear();
    run(5);
    expect([overworld.talk.peer, opened()]).toEqual([null, false]);
  });

  test('si la app se cierra a medias, el jugador se suelta solo', () => {
    meet();
    press();
    for (let i = 0; i < 80; i++) game.tick();
    expect(opened()).toBe(false);
  });

  test('con un estado guardado de antes se cierra, y con uno de a medias se suelta', () => {
    meet();
    const before = game.save();
    press();
    const during = game.save();
    before();
    run(3);
    expect([overworld.talk.peer, opened()]).toEqual([null, false]);
    during();
    run(5);
    expect([overworld.talk.peer, opened()]).toEqual([null, false]);
  });

  test('sin mapa se olvida', () => {
    meet();
    press();
    game.modules();
    run(1);
    expect(overworld.talk.peer).toBeNull();
  });

  test('si no se puede leer el mando, no se habla, pero se sigue viendo a los amigos', () => {
    game.noPad();
    meet();
    run(10);
    expect([overworld.talk.peer, seen]).toEqual([null, ['ana']]);
  });
});

describe('where: dónde sale cada uno en la pantalla', () => {
  test('tú y los amigos que se ven, encima de la cabeza', () => {
    put();
    const { self, friends: spots } = overworld.where();
    expect(self).toMatchObject({ screen: 0 });
    expect(spots.get('ana')!.x - self!.x).toBeCloseTo(-3.6);
    expect([...spots.keys()]).toEqual(['ana']);
  });

  test('sin mapa, nadie', () => {
    put();
    game.noPlayer();
    expect(overworld.where()).toEqual({ self: null, friends: new Map() });
  });
});
