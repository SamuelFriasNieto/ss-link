// La historia de Esmeralda: dónde está cada dato y qué cambia al dar un jefe. Las reglas son las de la familia.
import { type Emulator, EMULATOR, isUnavailable, MEMORY, PortRegistry, startSession } from '@ss-link/core';
import { STORY } from '@ss-link/family-pokemon';
import { gbaSystem } from '@ss-link/system-gba';
import { describe, expect, test } from 'vitest';
import { gen3Engine } from '../index';
import { BLOCK1, BLOCK2, romInfo } from '../test/fake-game';
import { FakeMap } from '../test/fake-map';
import { emptyCartridge, FakeSave } from '../test/fake-save';
import { BOSSES } from './bosses';
import { TRAINERS } from './trainers';

/** Un mapa en el que no espera ningún jefe: la Ruta 101. */
const NOWHERE = 0x0010;
const DEVON_GOODS = 269;

function start({ map = NOWHERE, girl = true } = {}) {
  const game = new FakeMap();
  const io = (block: number) => ({
    get: (at: number, size: number) => game.memory.read('main', { address: block + at, length: size })!.raw.slice(),
    put: (at: number, bytes: Uint8Array) => game.set(block + at, bytes),
  });
  const save = new FakeSave(io(BLOCK1), io(BLOCK2)).begin({ girl });
  game.move(map, 10, 10);
  let sram: Uint8Array | null = emptyCartridge();
  const ports = new PortRegistry();
  ports.set(MEMORY, game.memory);
  ports.set(EMULATOR, { saveRam: () => sram } as Partial<Emulator> as Emulator);
  const info = romInfo(game.version);
  const plugins = { systems: [gbaSystem], families: [], engines: [gen3Engine], features: [] };
  const story = startSession({ rom: info, match: gen3Engine.identify(info) }, plugins, ports).ctx.capabilities.get(STORY);
  if (isUnavailable(story)) throw new Error(story.reason);
  const goTo = (to: number) => game.move(to, 10, 10);
  const readyFor = (key: string) => {
    for (const r of BOSSES.find((b) => b.key === key)!.ready ?? []) {
      if ('var' in r) save.setVar(r.var, Math.max(r.min, save.variable(r.var)));
      if ('flag' in r) save.setFlag(r.flag);
      if ('badge' in r) save.badge(r.badge);
      if ('item' in r) save.fill('key', [[r.item, 1]]);
    }
  };
  const beaten = () => {
    const list = story.beaten();
    if (isUnavailable(list)) throw new Error(list.reason);
    return list.map((b) => b.key);
  };
  return { game, story, save, goTo, readyFor, beaten, sram: (s: Uint8Array | null) => void (sram = s) };
}

describe('de quién es la partida', () => {
  test('el nombre y el identificador', () => {
    expect(start().story.run()).toEqual({ story: 'emerald', name: 'MAYA', trainerId: 0x374accc9 });
  });
  test('en el título, sin nombre o a medio cargar no se ofrece', () => {
    const s = start();
    s.game.vblank(false);
    expect(isUnavailable(s.story.run())).toBe(true);
    s.game.vblank(true);
    expect(isUnavailable(s.story.run())).toBe(false);
    s.save.two.put(0, Uint8Array.of(0xff));
    expect(isUnavailable(s.story.run())).toBe(true);
    s.save.begin();
    s.game.title();
    expect(isUnavailable(s.story.run())).toBe(true);
  });
  test('mientras el juego cambia los bloques de sitio, vale lo último', () => {
    const s = start();
    s.save.badge(0);
    expect(s.beaten()).toEqual(['gym-roxanne']);
    s.game.vblank(false);
    s.save.badge(0, false);
    expect(s.beaten()).toEqual(['gym-roxanne']);
  });
});

describe('lo guardado', () => {
  test('es lo último del cartucho, no lo de la memoria', () => {
    const s = start();
    const sram = emptyCartridge();
    s.sram(sram);
    s.save.badge(0);
    s.save.saveTo(sram, 1);
    s.save.badge(1);
    s.save.setFlag(0x500 + 1);
    expect(s.beaten()).toEqual(['gym-roxanne', 'gym-brawly']);
    expect(s.story.saved()).toEqual({ beaten: [{ key: 'gym-roxanne', name: 'Petra' }], trainers: [] });
    s.save.saveTo(sram, 2);
    expect(s.story.saved()).toMatchObject({ beaten: [{ key: 'gym-roxanne' }, { key: 'gym-brawly' }], trainers: [1] });
  });
  test('de otra partida, o sin nada guardado, está vacío; sin cartucho, no se sabe', () => {
    const s = start();
    expect(s.story.saved()).toEqual({ beaten: [], trainers: [] });
    const other = new FakeSave().begin({ name: [0xbb, 0xff, 0, 0, 0, 0, 0, 0] });
    other.badge(0);
    s.sram(other.saveTo(emptyCartridge(), 1));
    expect(s.story.saved()).toEqual({ beaten: [], trainers: [] });
    s.sram(null);
    expect(isUnavailable(s.story.saved())).toBe(true);
  });
});

describe('dar un líder', () => {
  test('la medalla, la MT, su gimnasio y lo que deja el juego', () => {
    const s = start();
    s.readyFor('gym-roxanne');
    expect(s.story.catchUp(['gym-roxanne'])).toEqual([{ boss: { key: 'gym-roxanne', name: 'Petra' }, got: ['la Medalla Piedra', 'la MT39'] }]);
    expect(s.save.pocket('machines')).toEqual([[327, 1]]);
    // La medalla, la marca de la MT, la del gimnasio y las de vencidos: Petra y sus tres entrenadores.
    expect([0x867, 0xa5, 0x4f0, 0x500 + 265].map(s.save.flag)).toEqual([1, 1, 1, 1]);
    // La escena de la calle, y una medalla más para Norman.
    expect([0x405a, 0x4085].map(s.save.variable)).toEqual([1, 3]);
    expect(s.story.catchUp(['gym-roxanne'])).toEqual([]);
  });

  test('con la cuarta medalla Norman abre su gimnasio, sean las que sean', () => {
    const s = start();
    ['gym-roxanne', 'gym-brawly', 'gym-wattson', 'gym-flannery'].forEach(s.readyFor);
    s.save.setFlag(0x30d);
    s.story.catchUp(['gym-flannery', 'gym-brawly', 'gym-roxanne']);
    expect([s.save.variable(0x4085), s.save.flag(0x30d), s.save.flag(0x128)]).toEqual([5, 1, 0]);
    s.story.catchUp(['gym-wattson']);
    expect([s.save.variable(0x4085), s.save.flag(0x30d), s.save.flag(0x128)]).toEqual([6, 0, 1]);
    expect(s.story.catchUp(['gym-norman'])).toHaveLength(1);
    expect(s.save.variable(0x4085)).toBe(7);
  });

  test('la escena de la puerta espera a que entre en el gimnasio', () => {
    const s = start();
    s.readyFor('gym-flannery');
    s.story.catchUp(['gym-flannery']);
    expect(s.save.variable(0x4053)).toBe(0);
    expect(s.story.pending!()).toEqual([{ boss: { key: 'gym-flannery', name: 'Candela' }, place: 'el gimnasio de Pueblo Lavacalda' }]);
    s.goTo(BOSSES.find((b) => b.key === 'gym-flannery')!.exit!.map);
    s.story.catchUp([]);
    expect(s.save.variable(0x4053)).toBe(1);
    expect(s.story.pending!()).toEqual([]);
  });

  test('el rival de Calagua vuelve a su casa, que es la del otro', () => {
    for (const [girl, mays, brendans] of [
      [false, 0, 1],
      [true, 1, 0],
    ] as const) {
      const s = start({ girl });
      s.readyFor('rival-lilycove');
      const flags = ['male', 'female'].map((g) => BOSSES.find((b) => b.key === 'rival-lilycove')!.editions![g].clear![0]);
      flags.forEach((f) => s.save.setFlag(f));
      s.story.catchUp(['rival-lilycove']);
      expect(flags.map(s.save.flag)).toEqual([mays, brendans]);
    }
  });

  test('con un guion en marcha, o mientras se mueve la partida, no se escribe nada', () => {
    const s = start();
    s.readyFor('gym-roxanne');
    s.game.set(s.game.version.controlsLocked, [1]);
    expect(s.story.catchUp(['gym-roxanne'], [1])).toEqual([]);
    s.game.set(s.game.version.controlsLocked, [0]);
    s.story.run();
    s.game.vblank(false);
    expect(s.story.catchUp(['gym-roxanne'], [1])).toEqual([]);
    expect([s.save.flag(0x867), s.save.flag(0x501)]).toEqual([0, 0]);
    s.game.vblank(true);
    expect(s.story.catchUp(['gym-roxanne'], [1])).toHaveLength(1);
    expect(s.save.flag(0x501)).toBe(1);
  });
});

describe('la bolsa', () => {
  test('una MT que ya se tiene se suma: se gastan', () => {
    const s = start();
    s.readyFor('gym-roxanne');
    s.save.fill('machines', [
      [289, 2],
      [327, 1],
    ]);
    s.story.catchUp(['gym-roxanne']);
    expect(s.save.pocket('machines')).toEqual([
      [289, 2],
      [327, 2],
    ]);
  });

  test('si no caben más, el líder se da igual, sin marcar la MT: la dará él', () => {
    const s = start();
    s.readyFor('gym-roxanne');
    s.save.fill('machines', [[327, 99]]);
    expect(s.story.catchUp(['gym-roxanne'])[0].got).toEqual(['la Medalla Piedra']);
    expect([s.save.pocket('machines'), s.save.flag(0xa5)]).toEqual([[[327, 99]], 0]);
  });

  test('las piezas se dan al vencer al del túnel y se entregan en el museo', () => {
    const s = start();
    s.readyFor('aqua-rusturf-tunnel');
    s.save.fill('key', [
      [259, 1],
      [0, 0],
      [262, 1],
    ]);
    expect(s.story.catchUp(['aqua-rusturf-tunnel'])[0].got).toEqual(['las Piezas Devon']);
    expect(s.save.pocket('key')).toEqual([
      [259, 1],
      [DEVON_GOODS, 1],
      [262, 1],
    ]);
    s.save.setFlag(0x372);
    expect(s.story.catchUp(['aqua-slateport-museum'])).toHaveLength(1);
    expect(s.save.pocket('key').some(([item]) => item === DEVON_GOODS)).toBe(false);
  });

  test('sin sitio para lo que hace falta, el jefe espera', () => {
    const s = start();
    s.readyFor('aqua-rusturf-tunnel');
    s.save.fill(
      'key',
      Array.from({ length: 30 }, () => [259, 1] as const),
    );
    expect(s.story.catchUp(['aqua-rusturf-tunnel'])).toEqual([]);
  });

  test('las Super Ball se suman hasta 99 y luego van a otro hueco; llena, el jefe se da igual', () => {
    for (const [before, after] of [
      [[[3, 5]], [[3, 6]]],
      [
        [
          [3, 99],
          [4, 1],
        ],
        [
          [3, 99],
          [4, 1],
          [3, 1],
        ],
      ],
      [Array.from({ length: 16 }, () => [4, 99]), Array.from({ length: 16 }, () => [4, 99])],
    ] as [number, number][][][]) {
      const s = start();
      s.readyFor('aqua-petalburg-woods');
      s.save.fill('balls', before);
      expect(s.story.catchUp(['aqua-petalburg-woods'])).toHaveLength(1);
      expect(s.save.pocket('balls')).toEqual(after);
    }
  });

  test('si algo no está en su bolsillo, o las cantidades no salen con la clave, no se da nada', () => {
    for (const [pocket, item, quantity] of [
      ['machines', 13, 1],
      ['key', 289, 1],
      ['berries', 289, 1],
      ['balls', 13, 1],
      ['items', 133, 1],
      ['items', 13, 100],
      ['items', 13, 0],
    ] as const) {
      const s = start();
      s.readyFor('gym-roxanne');
      s.save.fill(pocket, [[item, quantity]]);
      expect(s.story.catchUp(['gym-roxanne']), `${item} en ${pocket}`).toEqual([]);
      expect(s.save.flag(0x867)).toBe(0);
    }
  });
});

describe('las tablas', () => {
  test('cada jefe se da una vez, queda vencido y espera a su momento', () => {
    for (const b of BOSSES) {
      const s = start();
      if (b.ready) {
        expect(s.story.catchUp([b.key]), b.key).toEqual([]);
        s.readyFor(b.key);
      }
      expect(s.beaten(), b.key).not.toContain(b.key);
      for (const map of b.awayFrom) {
        s.goTo(map);
        expect(s.story.catchUp([b.key]), `${b.key} en ${map}`).toEqual([]);
      }
      s.goTo(NOWHERE);
      expect(
        s.story.catchUp([b.key]).map((g) => g.boss.key),
        b.key,
      ).toEqual([b.key]);
      expect(s.beaten(), b.key).toContain(b.key);
      expect(s.story.catchUp([b.key])).toEqual([]);
    }
  });

  test('las claves no se repiten, los líderes van en orden y nadie comparte la Liga ni a los jefes', () => {
    expect(new Set(BOSSES.map((b) => b.key)).size).toBe(BOSSES.length);
    expect(BOSSES.filter((b) => b.badge).map((b) => b.badge!.bit)).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
    for (const n of [261, 262, 263, 264, 335, 265, 266, 267, 268, 269, 270, 271, 272, 804]) expect(TRAINERS.has(n)).toBe(false);
    // Los de la puerta usan números sin entrenador, y sus marcas no llegan a las del sistema.
    const doors = BOSSES.flatMap((b) => (b.exit ? [b.exit.leader] : []));
    expect(new Set(doors).size).toBe(doors.length);
    expect(doors.every((n) => n >= 855 && n <= 863)).toBe(true);
    expect(Math.max(...TRAINERS)).toBeLessThan(855);
  });
});
