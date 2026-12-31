import { isUnavailable, type Key } from '@ss-link/core';
import { type Actor, ON_SCREEN, OVERWORLD } from '@ss-link/family-pokemon';
import { describe, expect, test } from 'vitest';
import { sessionOf } from '../test/fake-game';
import { FakeMap, MAP, SHIFT, SIZE } from '../test/fake-map';
import { loadVersions } from '../versions';
import { BOX_AT, COPIES, FIRST_ID } from './code';

const capability = <T>(game: FakeMap, key: Key<T>): T => {
  const value = sessionOf(game).ctx.capabilities.get(key);
  if (isUnavailable(value)) throw new Error(value.reason);
  return value;
};
const setup = (version = loadVersions()[0]) => {
  const game = new FakeMap(version);
  const { ctx } = sessionOf(game);
  const overworld = ctx.capabilities.get(OVERWORLD);
  const screen = ctx.capabilities.get(ON_SCREEN);
  if (isUnavailable(overworld) || isUnavailable(screen)) throw new Error('no hay mapa');
  const me = () => {
    const self = overworld.self();
    if (typeof self === 'string' || isUnavailable(self)) throw new Error(JSON.stringify(self));
    return self;
  };
  /** Varios fotogramas pidiendo lo mismo. Devuelve a quién se ve. */
  const show = (friends: Record<string, Actor>, frames = 6) => {
    let seen: string[] = [];
    for (let i = 0; i < frames; i++) {
      seen = overworld.show(new Map(Object.entries(friends)));
      game.step();
    }
    return seen;
  };
  return { game, overworld, screen, me, show };
};
const friendOf = (me: Actor, over: Partial<Actor> = {}): Actor => ({ ...me, x: me.x + 2, ...over });

describe('cómo se te ve', () => {
  test('en una ruta, con las casillas de toda la zona, que empiezan en cero', () => {
    const { me } = setup();
    expect(me()).toEqual({
      world: 'emerald',
      mapId: MAP.north,
      x: 10 + SHIFT,
      y: 10,
      outdoors: true,
      area: MAP.north,
      facing: 'down',
      look: 'boy',
      pace: 'walk',
    });
  });

  test('en la de al lado siguen, y es la misma zona', () => {
    const { game, me } = setup();
    game.move(MAP.south, 3, 0);
    expect(me()).toMatchObject({ mapId: MAP.south, x: 3, y: SIZE.height, area: MAP.north });
  });

  test('en un interior, las del mapa', () => {
    const { game, me } = setup();
    game.move(MAP.inside, 3, 4);
    expect(me()).toEqual({ world: 'emerald', mapId: MAP.inside, x: 3, y: 4, outdoors: false, facing: 'down', look: 'boy', pace: 'walk' });
  });

  test.each([
    ['corre', 0xa1, 'run'],
    ['en la de carreras', 0x02, 'bike'],
    ['en la acrobática', 0x04, 'bike'],
    ['con Surf', 0x08, 'surf'],
    ['bajo el agua', 0x10, 'surf'],
  ])('%s', (_what, flags, pace) => {
    const { game, me } = setup();
    game.set(game.version.avatar, [flags]);
    expect(me().pace).toBe(pace);
  });

  test('la chica, mirando a la izquierda y encima de un puente', () => {
    const { game, me } = setup();
    game.set(game.version.avatar + 7, [1]);
    game.set(game.version.objects + 0x18, [0x33]);
    game.set(game.version.objects + 0x0b, [0x4f]);
    expect(me()).toMatchObject({ look: 'girl', facing: 'left', exact: { x: (10 + SHIFT) * 16 + 8, y: 168, height: 16 } });
  });

  test('en un combate no hay mapa, y escondido tampoco se te dibuja, hasta que puedas moverte', () => {
    const { game, overworld } = setup();
    game.set(game.version.objects + 1, [0x20]);
    expect(overworld.self()).toBe('hidden');
    game.word(game.version.main + 4, 0x0803_8421);
    expect(overworld.self()).toBe('away');
    game.word(game.version.main + 4, game.version.functions.fieldScreen | 1);
    game.set(game.version.objects + 1, [0]);
    game.set(game.version.controlsLocked, [1]);
    expect(overworld.self()).toBe('hidden');
    game.set(game.version.controlsLocked, [0]);
    expect(overworld.self()).toMatchObject({ mapId: MAP.north });
  });
});

describe('los amigos', () => {
  test.each(loadVersions())('en $id aparecen en su casilla, con su altura, y se dice quién se ve', (version) => {
    const { game, me, show } = setup(version);
    expect(show({ ana: friendOf(me(), { facing: 'left' }) })).toEqual(['ana']);
    const o = game.object(game.slotOf(FIRST_ID));
    expect([o[5], o[0x0b], o[0x10] - 7, o[0x12] - 7, o[0x18] & 15]).toEqual([0, 0x33, 12, 10, 3]);
  });

  test('desde la ruta de al lado se ve a quien está en esta, contado desde aquí', () => {
    const { game, me, show } = setup();
    const ana = friendOf(me(), { y: SIZE.height - 1 });
    game.move(MAP.south, 10, 2);
    expect(show({ ana })).toEqual(['ana']);
    const o = new DataView(game.object(game.slotOf(FIRST_ID)).slice().buffer);
    expect([o.getInt16(0x10, true) - 7, o.getInt16(0x12, true) - 7]).toEqual([12 + SHIFT, -1]);
  });

  test('entre dos rutas que se tocan se cuenta por donde se tocan, aunque la vuelta a la zona no cierre', () => {
    const { game, me, show } = setup();
    game.move(MAP.east, 1, 29);
    const ana = me();
    game.move(MAP.south, 16, 2);
    expect(show({ ana })).toEqual(['ana']);
    const o = game.object(game.slotOf(FIRST_ID));
    expect([o[0x10] - 7, o[0x12] - 7]).toEqual([SIZE.width + 1, 1]);
  });

  test('ni lejos, ni en otro mapa, ni en otro mundo, ni en una zona inventada', () => {
    const { game, me, show } = setup();
    const here = me();
    const far = {
      lejos: friendOf(here, { x: here.x + 10 }),
      otro: friendOf(here, { mapId: MAP.inside, outdoors: false }),
      mundo: friendOf(here, { world: 'hgss' }),
      zona: friendOf(here, { area: 77 }),
      mapa: friendOf(here, { mapId: 0xffff }),
    };
    expect(show(far)).toEqual([]);
    expect(game.made).toEqual([]);
  });

  test('andan hasta su sitio, más deprisa si van con retraso, y luego miran hacia donde miran', () => {
    const { game, me, show } = setup();
    const ana = friendOf(me());
    show({ ana });
    show({ ana: { ...ana, x: ana.x + 1 } }, 1);
    expect(game.finish(FIRST_ID)).toBe(0x0b);
    show({ ana: { ...ana, y: ana.y + 2, pace: 'run' } }, 1);
    expect(game.finish(FIRST_ID)).toBe(0x2d);
    show({ ana: { ...ana, facing: 'up' } }, 1);
    expect(game.finish(FIRST_ID)).toBe(1);
    show({ ana: { ...ana, x: ana.x + 1 } }, 1);
    show({ ana: { ...ana, y: ana.y + 1 } }, 1);
    expect(game.finish(FIRST_ID)).toBe(0x0b); // la que tenía, sin interrumpirla
  });

  test('el que no es como el jugador lleva la copia de su dibujo, con sus colores', () => {
    const { game, me, show } = setup();
    show({ ana: friendOf(me(), { look: 'girl', pace: 'bike' }) });
    expect(game.object(game.slotOf(FIRST_ID))[5]).toBe(COPIES.girl.at + 1);
    const colors = game.version.palettes + 27 * 32;
    expect(game.u32(colors)).toBe(0x1212_1212);
    expect(game.made).toEqual(['tintPalette', 'spawn']);
    game.word(colors, 0); // otro personaje pone los suyos
    show({ ana: friendOf(me(), { look: 'girl', pace: 'bike' }) });
    expect(game.u32(colors)).toBe(0x1212_1212);
  });

  test('con Surf lleva debajo su Pokémon, que se va antes que él; el del jugador no se toca', () => {
    const { game, me, show } = setup();
    game.mount(1, 0);
    const ana = friendOf(me(), { pace: 'surf' });
    show({ ana });
    expect(game.made).toEqual(['spawn', 'surfMount']);
    expect(game.u32(game.version.effectArguments)).toBe(12 + 7);
    expect(game.memory.read('main', { address: game.version.sprites + 21 * 0x44 + 0x2e, length: 1 })!.raw[0]).toBe(1);
    show({ ana: { ...ana, pace: 'walk' } });
    expect(game.made.slice(2)).toEqual(['destroySprite', 'remove', 'spawn']);
  });

  test('bajo el agua, buceando', () => {
    const { game, me, show } = setup();
    game.move(MAP.deep, 10, 10);
    show({ ana: friendOf(me(), { look: 'girl', pace: 'surf' }) });
    expect(game.object(game.slotOf(FIRST_ID))[5]).toBe(112);
    expect(game.made).toEqual(['spawn']);
  });

  test('al irse se quitan, y también los que trae un estado de guardado', () => {
    const { game, me, show } = setup();
    show({ ana: friendOf(me()) });
    game.person(9, { id: FIRST_ID + 3, x: 5, y: 5 });
    game.person(10, { id: 4, x: 5, y: 5 });
    show({}, 6);
    expect(game.ids()).toEqual([0xff, 4]);
  });

  test('siguen mientras hablas y se crea a otros, pero no hasta que el mapa ha acabado de montarse', () => {
    const { game, me, show } = setup();
    const ana = friendOf(me());
    game.set(game.version.controlsLocked, [1]);
    expect(show({ ana })).toEqual([]);
    game.set(game.version.controlsLocked, [0]);
    show({ ana });
    game.set(game.version.controlsLocked, [1]);
    expect(show({ ana, luis: { ...ana, y: ana.y + 1 } })).toEqual(['ana', 'luis']);
  });

  test('una llamada que el juego no ha llegado a hacer se retira al salir del mapa', () => {
    const { game, me, overworld } = setup();
    overworld.show(new Map([['ana', friendOf(me())]]));
    expect(game.u32(BOX_AT)).toBe(1);
    game.word(game.version.main + 4, 0x0803_8421);
    expect(overworld.show(new Map())).toEqual([]);
    expect(game.u32(BOX_AT)).toBe(0);
  });

  test('si el juego no puede crear a uno, no se insiste en cada fotograma', () => {
    const { game, me, show } = setup();
    game.calls.set(game.version.functions.spawn, () => (game.made.push('spawn'), 16));
    show({ ana: friendOf(me()) }, 50);
    expect(game.made).toEqual(['spawn']);
    show({ ana: friendOf(me()) }, 20);
    expect(game.made).toEqual(['spawn', 'spawn']);
  });

  test('con el programa cambiado no se escribe nada, y se dice', () => {
    const { game, overworld } = setup();
    game.set(game.version.functions.collides, [0, 0]);
    expect(overworld.self()).toMatchObject({ unavailable: true, reason: expect.stringContaining('No se reconoce') });
    expect(game.u32(0x08f0_0000)).toBe(0xffff_ffff);
  });

  test('el código se pone ya en el título, y no antes de que haya memoria: un estado con amigos puede cargarse desde ahí', () => {
    const { game, overworld } = setup();
    game.word(game.version.main + 4, 0x0802_0000);
    const { read } = game.memory;
    game.memory.read = () => null;
    expect(overworld.self()).toBe('away');
    game.memory.read = read;
    expect(game.u32(0x08f0_0000)).toBe(0xffff_ffff);
    expect(overworld.self()).toBe('away');
    expect(game.u32(0x08f0_0000)).not.toBe(0xffff_ffff);
  });

  test('una segunda sesión con el mismo juego abierto reconoce lo suyo', () => {
    const { game, me } = setup();
    me();
    expect(capability(game, OVERWORLD).self()).toMatchObject({ mapId: MAP.north });
  });
});

test('dónde sale la cabeza de cada uno, contando la cámara', () => {
  const { game, me, show, screen } = setup();
  show({ ana: friendOf(me()) });
  const at = game.version.sprites + game.slotOf(FIRST_ID) * 0x44;
  game.set(at + 0x20, new Uint8Array(Int16Array.of(100, 60, 1, -2).buffer));
  game.set(game.version.spriteOffset, new Uint8Array(Int16Array.of(-10, 5).buffer));
  expect(screen.where().friends.get('ana')).toEqual({ screen: 0, x: 91, y: 55 });
  expect(screen.where().self).toMatchObject({ screen: 0 });
});

describe('lo que hace el juego con nuestro código', () => {
  const ready = () => {
    const all = setup();
    all.me();
    return all.game;
  };

  test('al guardar copia a todos menos a los amigos, cuyo hueco queda vacío', () => {
    const game = ready();
    game.person(1, { id: 7, x: 1, y: 2 });
    game.person(2, { id: FIRST_ID, x: 1, y: 2 });
    game.person(3, { id: FIRST_ID + 6, x: 1, y: 2 });
    game.person(4, { id: FIRST_ID + 7, x: 1, y: 2 });
    game.run('saveObjects');
    const saved = (slot: number) => game.memory.read('main', { address: 0x0202_5a48 + 0xa30 + slot * 0x24, length: 0x24 })!.raw;
    for (const slot of [0, 1, 4, 5]) expect(saved(slot)).toEqual(game.object(slot));
    for (const slot of [2, 3]) expect([saved(slot)[0], saved(slot)[8]]).toEqual([0, 0xff]);
  });

  test('nadie choca con un amigo, y sí con los del juego, también en la casilla que dejan', () => {
    const game = ready();
    const me = game.version.objects;
    game.person(1, { id: 7, x: 5, y: 5 });
    game.person(2, { id: FIRST_ID, x: 6, y: 5 });
    game.person(3, { id: 8, x: 8, y: 5, height: 4 });
    const hits = (x: number, y: number) => game.run('collides', me, x + 7, y + 7);
    expect([hits(5, 5), hits(6, 5), hits(8, 5), hits(9, 9)]).toEqual([1, 0, 0, 0]);
    game.set(game.version.objects + 0x24 + 0x10, [20, 0]);
    expect(hits(5, 5)).toBe(1);
  });

  test('al pulsar A el juego no encuentra a un amigo, pero sí a quien esté en su casilla', () => {
    const game = ready();
    game.person(1, { id: FIRST_ID, x: 6, y: 5 });
    const at = (x: number, height: number) => game.run('objectAt', x + 7, 5 + 7, height);
    expect(at(6, 3)).toBe(16);
    game.person(2, { id: 8, x: 6, y: 5 });
    expect([at(6, 3), at(6, 0), at(6, 4), at(7, 3)]).toEqual([2, 2, 16, 16]);
  });

  test('sin huecos, un amigo cede el suyo a uno del juego, y nunca al revés', () => {
    const game = ready();
    const OUT = 0x0300_7000;
    const ask = (id: number) => [game.run('freeObject', id, 1, 0, OUT), game.u32(OUT) & 0xff];
    expect(ask(30)).toEqual([0, 1]);
    for (let i = 1; i < 16; i++) game.person(i, { id: i === 9 ? FIRST_ID : i, x: i, y: 5 });
    expect(ask(3)[0]).toBe(1); // ya está
    expect(ask(FIRST_ID + 1)[0]).toBe(1);
    expect(game.friends()).toEqual([FIRST_ID]);
    expect(ask(30)).toEqual([0, 9]);
    expect(game.friends()).toEqual([]);
    game.person(9, { id: 40, x: 1, y: 5 });
    expect(ask(30)[0]).toBe(1);
  });
});
