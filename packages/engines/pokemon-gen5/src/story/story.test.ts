// La historia de Blanco y Negro: dónde está cada dato y qué cambia al dar un jefe. Las reglas son las de la familia.
import { type Emulator, EMULATOR, isUnavailable, MEMORY, PortRegistry } from '@ss-link/core';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { program } from '../game';
import { watchField } from '../overworld/field-watch';
import { FakeMap } from '../test/fake-map';
import { cartridge, COPY, FakeSave } from '../test/fake-save';
import { loadVersions } from '../versions';
import { BOSSES } from './bosses';
import { createStory } from './story';
import { TRAINERS } from './trainers';

const version = loadVersions()[0];
const CONTROL = 0x02240000;
const BLOCK = 0x0221bb6c;
/** Un mapa en el que no espera ningún jefe: la Ruta 1. */
const ROUTE_1 = 317;
const trainerFlag = (n: number) => 1420 + n;

function start({ map = ROUTE_1, edition = 20 } = {}) {
  const game = new FakeMap();
  game.w(version.savePointer, CONTROL);
  game.w(CONTROL + 0x98, BLOCK);
  const at = BLOCK - 0x02000000;
  const save = new FakeSave(game.raw.subarray(at, at + COPY)).begin({ edition });
  game.enter(map, 100, 100);
  let sram: Uint8Array | null = cartridge(null);
  const ports = new PortRegistry();
  ports.set(MEMORY, game.memory);
  ports.set(EMULATOR, { saveRam: () => sram } as Partial<Emulator> as Emulator);
  const story = createStory({ ports, locale: 'es' }, version, watchField(game.memory, 'main', version));
  for (let i = 0; i < 3; i++) {
    story.run();
    vi.advanceTimersByTime(1000);
  }
  const goTo = (to: number) => game.enter(to, 100, 100);
  /** Guarda dentro del juego: las dos copias. */
  const saveGame = (count: number) => {
    const copy = new FakeSave(save.bytes.slice()).seal(count);
    sram = cartridge(copy);
  };
  const readyFor = (key: string) => {
    for (const r of BOSSES.find((b) => b.key === key)!.ready ?? []) {
      if ('var' in r) save.setVar(r.var, Math.max(r.min, save.variable(r.var)));
      if ('flag' in r) save.setFlag(r.flag);
    }
  };
  const beaten = () => {
    const list = story.beaten();
    if (isUnavailable(list)) throw new Error(list.reason);
    return list.map((b) => b.key);
  };
  return { game, story, save, goTo, saveGame, readyFor, beaten, cartridge: (s: Uint8Array | null) => void (sram = s) };
}

beforeEach(() => void vi.useFakeTimers({ now: new Date(2026, 11, 25, 20, 0, 0) }));
afterEach(() => void vi.useRealTimers());

describe('de quién es la partida', () => {
  test('Blanco y Negro son la misma historia', () => {
    for (const edition of [20, 21]) expect(start({ edition }).story.run()).toEqual({ story: 'bw', name: 'MAYA', trainerId: 0x374cacc9 });
  });
  test('sin empezar, o de otro juego, no se ofrece', () => {
    expect(isUnavailable(start({ edition: 22 }).story.run())).toBe(true);
    const s = start();
    s.save.put16(0x19404, 0xffff);
    expect(isUnavailable(s.story.run())).toBe(true);
    s.game.w(version.savePointer, 0);
    expect(isUnavailable(s.story.beaten())).toBe(true);
  });
});

describe('lo guardado', () => {
  test('es lo del cartucho, no lo de la memoria', () => {
    const s = start();
    s.save.setBadges(1);
    s.saveGame(1);
    s.save.setBadges(3);
    s.save.setFlag(trainerFlag(1));
    expect(s.beaten()).toEqual(['gym-striaton', 'gym-lenora']);
    expect(s.story.saved()).toEqual({ beaten: [{ key: 'gym-striaton', name: 'el líder de Ciudad Gres' }], trainers: [] });
    s.saveGame(2);
    expect(s.story.saved()).toMatchObject({ trainers: [1] });
  });
  test('de otra partida, o sin nada guardado, está vacío; sin cartucho, no se sabe', () => {
    const s = start();
    expect(s.story.saved()).toEqual({ beaten: [], trainers: [] });
    s.cartridge(cartridge(new FakeSave().begin({ name: 'OTRA' }).seal(1)));
    expect(s.story.saved()).toEqual({ beaten: [], trainers: [] });
    s.cartridge(null);
    expect(isUnavailable(s.story.saved())).toBe(true);
  });
});

describe('dar un líder', () => {
  test('la medalla con su fecha, la MT, su gimnasio y lo que deja el juego', () => {
    const s = start();
    s.readyFor('gym-lenora');
    [548, 552, 562, 563, 648].forEach((f) => s.save.setFlag(f));
    expect(s.story.catchUp(['gym-lenora'])).toEqual([{ boss: { key: 'gym-lenora', name: 'Aloe' }, got: ['la Medalla Base', 'la MT67'] }]);
    expect(s.save.badges()).toBe(2);
    expect(s.save.badgeDate(1)).toEqual([26, 12, 25]);
    expect(s.save.pocket('machines')).toEqual([[394, 1]]);
    expect([126, 550, 564, 2416, 2418].map(s.save.flag)).toEqual([1, 1, 1, 1, 1]);
    expect([548, 552, 562, 563, 648].map(s.save.flag)).toEqual([0, 0, 0, 0, 0]);
    expect(s.story.catchUp(['gym-lenora'])).toEqual([]);
  });

  test('la escena de la puerta espera a que entre en el gimnasio', () => {
    const s = start();
    s.readyFor('gym-lenora');
    s.story.catchUp(['gym-lenora']);
    expect([0x4084, 0x4092].map(s.save.variable)).toEqual([0, 2]);
    expect(s.story.pending!()).toEqual([{ boss: { key: 'gym-lenora', name: 'Aloe' }, place: 'el gimnasio de Ciudad Esmalte' }]);
    s.goTo(19);
    s.story.catchUp([]);
    expect([0x4084, 0x4092].map(s.save.variable)).toEqual([2, 3]);
    expect(s.story.pending!()).toEqual([]);
  });

  test('el octavo es otro en cada juego, con la misma clave y su marca', () => {
    for (const [edition, mark, other] of [
      [20, 2424, 2425],
      [21, 2425, 2424],
    ]) {
      const s = start({ edition });
      s.readyFor('gym-opelucid');
      expect(s.story.catchUp(['gym-opelucid']).map((g) => g.boss.name)).toEqual(['el líder de Ciudad Caolín']);
      expect([mark, other].map(s.save.flag)).toEqual([1, 0]);
    }
  });

  test('con un evento en marcha no se escribe nada', () => {
    const s = start();
    s.game.event(true);
    expect(s.story.catchUp(['gym-elesa'], [1])).toEqual([]);
    expect(s.save.badges()).toBe(0);
    s.game.event(false);
    expect(s.story.catchUp(['gym-elesa'], [1])).toHaveLength(1);
    expect(s.save.flag(trainerFlag(1))).toBe(1);
  });
});

describe('la mochila', () => {
  test('las MT van en el orden del juego: 1 a 92, 93 a 95 y las MO', () => {
    const s = start();
    s.save.fill('machines', [
      [328, 1],
      [419, 1],
      [618, 1],
      [420, 1],
    ]);
    s.story.catchUp(['gym-elesa']);
    expect(s.save.pocket('machines').map(([item]) => item)).toEqual([328, 399, 419, 618, 420]);
  });

  test('una MT que ya se tiene no se repite, y el líder se da igual', () => {
    const s = start();
    s.save.fill('machines', [[399, 1]]);
    expect(s.story.catchUp(['gym-elesa'])[0].got).toEqual(['la Medalla Voltio']);
    expect(s.save.pocket('machines')).toEqual([[399, 1]]);
  });

  test('Bel da la MO02 y Cheren la MO03, una sola vez', () => {
    for (const [key, item] of [
      ['bianca-driftveil', 421],
      ['cheren-twist', 422],
    ] as const) {
      const s = start();
      s.readyFor(key);
      expect(s.story.catchUp([key])).toHaveLength(1);
      expect(s.save.pocket('machines')).toEqual([[item, 1]]);
    }
  });

  test('lo opcional: las bayas se ordenan por número y las medicinas nuevas van delante, como en el juego', () => {
    const s = start();
    s.save.fill('berries', [
      [149, 2],
      [157, 1],
    ]);
    s.save.fill('medicine', [[17, 3]]);
    s.readyFor('cheren-route-10');
    expect(s.story.catchUp(['cheren-striaton', 'bianca-route-8', 'cheren-route-10']).map((g) => g.got)).toEqual([
      ['3 Bayas Aranja'],
      ['un Restaurar Todo'],
      ['2 Revivir Máximo'],
    ]);
    expect(s.save.pocket('berries')).toEqual([
      [149, 2],
      [155, 3],
      [157, 1],
    ]);
    expect(s.save.pocket('medicine')).toEqual([
      [29, 2],
      [23, 1],
      [17, 3],
    ]);
  });

  test('si ya hay, se suma sin mover nada; si no cabe, el jefe se da igual', () => {
    const s = start();
    s.save.fill('medicine', [
      [17, 3],
      [23, 4],
    ]);
    s.save.fill('berries', [[155, 998]]);
    expect(s.story.catchUp(['cheren-striaton', 'bianca-route-8']).map((g) => g.got)).toEqual([[], ['un Restaurar Todo']]);
    expect(s.save.pocket('medicine')).toEqual([
      [17, 3],
      [23, 5],
    ]);
    expect(s.save.pocket('berries')).toEqual([[155, 998]]);
  });

  test('si en un bolsillo hay algo que no es suyo, no se da nada', () => {
    for (const [pocket, item] of [
      ['machines', 17],
      ['key', 328],
      ['berries', 328],
      ['medicine', 155],
      ['items', 420],
    ] as const) {
      const s = start();
      s.save.fill(pocket, [[item, 1]]);
      expect(s.story.catchUp(['gym-elesa'])).toEqual([]);
      expect(s.save.badges()).toBe(0);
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
      s.goTo(ROUTE_1);
      expect(s.story.catchUp([b.key]).map((g) => g.boss.key)).toEqual([b.key]);
      expect(s.beaten(), b.key).toContain(b.key);
      expect(s.story.catchUp([b.key])).toEqual([]);
    }
  });

  test('las claves no se repiten, los entrenadores de un gimnasio son corrientes y nadie comparte la Liga', () => {
    expect(new Set(BOSSES.map((b) => b.key)).size).toBe(BOSSES.length);
    expect(BOSSES.filter((b) => b.badge).map((b) => b.badge!.bit)).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
    for (const elite of [228, 229, 230, 231, 232, 407]) expect(TRAINERS.has(elite)).toBe(false);
    // Los de los estadios de Mayólica, que están para volver a combatir, y los que el juego limpia.
    for (const n of [314, 334, 353, 363, 513, 544, 604]) expect(TRAINERS.has(n)).toBe(false);
    expect([...TRAINERS].every((n) => trainerFlag(n) < program.items.flags)).toBe(true);
  });

  test('ningún jefe se da en el mapa donde salta una escena que deja lista', () => {
    // De los mapas de la ROM: variable, valor y mapa de las escenas que saltan al entrar o al pisar una casilla.
    const scenes = [
      [0x4095, 1, 321],
      [0x408c, 1, 154],
      [0x409c, 1, 326],
      [0x40ac, 1, 51],
      [0x40af, 4, 31],
      [0x4093, 1, 329],
      [0x4093, 2, 329],
      [0x408f, 4, 96],
      [0x40b4, 1, 198],
      [0x40a7, 1, 205],
    ];
    for (const b of BOSSES)
      for (const [id, value] of b.vars ?? []) for (const [v, x, map] of scenes) if (v === id && x === value) expect(b.awayFrom, b.key).toContain(map);
  });
});
