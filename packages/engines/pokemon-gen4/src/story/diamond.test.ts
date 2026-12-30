// La historia de Diamante: el mismo código que la de Platino, con los datos y las tablas de su programa (#273).
import { isUnavailable } from '@ss-link/core';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { dataFor } from '../game';
import { BLOCK, sinnohStory, trainerFlag } from '../test/sinnoh-story';
import { storyTables } from './tables';
import { texts } from '../texts';

const program = dataFor('diamond');
const tables = storyTables(program, texts.es)!;

// Las posiciones, escritas aparte de los datos para no repetir sus errores.
const LAYOUT = { party: 0x2a4, profile: 0x278, vars: 0xfb0, keyItems: 0xacc, tms: 0xb94, balls: 0xef4, location: 0x144c };
/** Un mapa en el que no espera ningún jefe: la Ruta 202. */
const ROUTE = 343;
const [VEILSTONE_GYM, HEARTHOME_GYM, CANALAVE_GYM] = [133, 88, 35];
const [ROARK, GARDENIA, MAYLENE, WAKE, FANTINA, BYRON, CANDICE, VOLKNER] = [246, 315, 317, 316, 318, 250, 319, 320];
const LEADERS = ['gym-roark', 'gym-gardenia', 'gym-maylene', 'gym-wake', 'gym-fantina', 'gym-byron', 'gym-candice', 'gym-volkner'];

/** Diamante y Perla no apuntan en el perfil de qué juego es, a diferencia de los demás: se queda a 0. */
const start = ({ map = ROUTE, version = 0 } = {}) => sinnohStory(program, LAYOUT, { map, version });

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

test('su historia es la de Diamante y Perla: no se empareja con la de Platino, aunque compartan mundo', () => {
  expect(start().story.run()).toEqual({ story: 'dp', name: 'MAYA', trainerId: 0x374cacc9 });
  expect(storyTables(dataFor('platinum'), texts.es)).not.toEqual(tables);
  expect(isUnavailable(start({ version: 12 }).story.run())).toBe(true);
});

test('sin partida empezada, no hay historia: el perfil está vacío', () => {
  const s = start();
  for (let i = 0; i < 0x20; i += 4) s.game.w(BLOCK + LAYOUT.profile + i, 0);
  expect(isUnavailable(s.story.run())).toBe(true);
});

describe('los líderes', () => {
  test('los ocho, con Fantina la quinta, y cada uno cuenta por su medalla', () => {
    const s = start();
    s.setBadges(0xff);
    expect(s.beaten()).toEqual(LEADERS);
    s.setBadges(1 << 4);
    expect(s.beaten()).toEqual(['gym-fantina']);
  });

  test('Roco da su medalla, su MT y lo que el juego hace al vencerlo, y lo cuenta', () => {
    const s = start();
    s.readyFor('gym-roark');
    [408, 442, 443].forEach(s.setFlag);
    expect(s.story.catchUp(['gym-roark'])).toEqual([{ boss: { key: 'gym-roark', name: 'Roco' }, got: ['la Medalla Lignito', 'la MT76'] }]);
    expect(s.badges()).toBe(1);
    expect(s.tms()).toEqual([403]);
    expect([117, 605, 438, trainerFlag(244), trainerFlag(245)].map(s.flag)).toEqual([1, 1, 1, 1, 1]);
    expect([408, 442, 443].map(s.flag)).toEqual([0, 0, 0]);
    expect([16624, 16505, 16503].map(s.variable)).toEqual([1, 2, 3]);
    // Y lo que el juego hace antes: Roco ya no está en la mina, ni el rival ante el gimnasio.
    expect([122, 424, 410].map(s.flag)).toEqual([1, 1, 1]);
    expect(s.story.catchUp(['gym-roark'])).toEqual([]);
  });

  test.each([
    ['gym-roark', 16503, 2],
    ['gym-byron', 16504, 1],
    ['gym-volkner', 16510, 1],
  ])('%s espera a que la variable %i llegue a %i', (key, id, value) => {
    const s = start();
    s.setVar(id, value - 1);
    expect(s.story.catchUp([key])).toEqual([]);
    s.setVar(id, value);
    expect(s.story.catchUp([key]).map((g) => g.boss.key)).toEqual([key]);
  });

  test.each([
    ['gym-fantina', 2445], // la MO03 de las ruinas: antes, su gimnasio está cerrado
    ['gym-candice', 257], // el almacén de Rocavelo
  ])('%s espera a la marca %i', (key, flag) => {
    const s = start();
    expect(s.story.catchUp([key])).toEqual([]);
    s.setFlag(flag);
    expect(s.story.catchUp([key])).toHaveLength(1);
  });

  test('cada uno, al darse, queda vencido con su MT y no se da dos veces', () => {
    for (const [key, tm] of [
      ['gym-roark', 403],
      ['gym-gardenia', 413],
      ['gym-maylene', 387],
      ['gym-wake', 382],
      ['gym-fantina', 392],
      ['gym-byron', 418],
      ['gym-candice', 399],
      ['gym-volkner', 384],
    ] as const) {
      const s = start();
      s.readyFor(key);
      expect(
        s.story.catchUp([key]).map((g) => g.got.length),
        key,
      ).toEqual([2]);
      expect(s.beaten()).toContain(key);
      expect(s.tms()).toEqual([tm]);
      expect(s.story.catchUp([key]), key).toEqual([]);
    }
  });

  test('Gardenia y Lectro ya no están donde esperaban, tapando la puerta de su gimnasio', () => {
    const s = start();
    s.readyFor('gym-volkner');
    s.story.catchUp(['gym-gardenia', 'gym-volkner']);
    expect([575, 354, 671, 599].map(s.flag)).toEqual([1, 1, 1, 1]);
  });
});

describe('los demás jefes', () => {
  const others = tables.bosses.filter((b) => !b.badge);

  test('el rival, los comandantes y Helio, en el orden de la historia', () => {
    expect(tables.bosses.map((b) => b.key)).toEqual([
      'rival-route-203',
      'gym-roark',
      'mars-windworks',
      'gym-gardenia',
      'jupiter-eterna',
      'rival-hearthome',
      'gym-maylene',
      'gym-wake',
      'rival-pastoria',
      'gym-fantina',
      'rival-canalave',
      'gym-byron',
      'saturn-valor',
      'mars-verity',
      'gym-candice',
      'cyrus-hq',
      'saturn-hq',
      'cyrus-spear-pillar',
      'gym-volkner',
      'rival-league',
    ]);
  });

  test('cada uno, al darse, queda vencido y no se da dos veces', () => {
    for (const b of others) {
      const s = start();
      s.readyFor(b.key);
      expect(s.beaten(), b.key).not.toContain(b.key);
      expect(
        s.story.catchUp([b.key]).map((g) => g.boss.key),
        b.key,
      ).toEqual([b.key]);
      expect(s.beaten(), b.key).toContain(b.key);
      expect(s.story.catchUp([b.key]), b.key).toEqual([]);
    }
  });

  test.each([
    ['mars-windworks', 16521, 1], // la niña de la Ruta 205
    ['jupiter-eterna', 16506, 1], // Corte
    ['rival-hearthome', 16507, 1], // la sala de concursos
    ['saturn-valor', 16504, 5], // la explosión
    ['cyrus-hq', 16595, 2], // el Lago Agudeza
    ['saturn-hq', 16595, 2],
    ['cyrus-spear-pillar', 16536, 1], // los dos reclutas de la entrada
  ])('%s espera a que la variable %i llegue a %i', (key, id, value) => {
    const s = start();
    s.setVar(id, value - 1);
    expect(s.story.catchUp([key])).toEqual([]);
    s.setVar(id, value);
    expect(s.story.catchUp([key])).toHaveLength(1);
  });

  test.each([
    ['rival-pastoria', 258], // el recluta ya ha huido hacia el este
    ['mars-verity', 318], // Saturno, en el Lago Valor
  ])('%s espera a la marca %i', (key, flag) => {
    const s = start();
    expect(s.story.catchUp([key])).toEqual([]);
    s.setFlag(flag);
    expect(s.story.catchUp([key])).toHaveLength(1);
  });

  test('Venus en el Valle Eólico: su guardia de la puerta ya no está', () => {
    const s = start();
    s.readyFor('mars-windworks');
    s.setFlag(535);
    s.story.catchUp(['mars-windworks']);
    expect([16521, 16591].map(s.variable)).toEqual([2, 2]);
    expect([428, 450, 448, 451, 452, 534].map(s.flag)).toEqual([1, 1, 1, 1, 1, 1]);
    expect(s.flag(535)).toBe(0);
  });

  test('Ceres en Vetusta no toca la variable de Cintia, que da Corte', () => {
    const s = start();
    s.readyFor('jupiter-eterna');
    s.story.catchUp(['jupiter-eterna']);
    expect(s.variable(16506)).toBe(1);
  });

  test('Venus en el Lago Veraz: Serbal ya no pide ayuda, y Ceres espera en el Lago Agudeza', () => {
    const s = start();
    s.readyFor('mars-verity');
    [472, 594].forEach(s.setFlag);
    s.story.catchUp(['mars-verity']);
    expect([16535, 16595].map(s.variable)).toEqual([1, 1]);
    expect([186, 478, 472, 594].map(s.flag)).toEqual([1, 1, 0, 0]);
  });

  test('Helio en la Base Galaxia da la Master Ball, y Saturno cuenta con el botón pulsado', () => {
    const s = start();
    s.readyFor('cyrus-hq');
    s.fill(BLOCK + LAYOUT.balls, [[4, 20]]);
    s.setFlag(691);
    expect(s.story.catchUp(['cyrus-hq', 'saturn-hq']).map((g) => g.got)).toEqual([['una Master Ball'], []]);
    expect(s.balls()).toEqual([
      [4, 20],
      [1, 1],
    ]);
    expect([173, 2429, 595, 596, 597, 691].map(s.flag)).toEqual([1, 1, 1, 1, 1, 0]);
    // A 1 no deja salir de la sala.
    expect(s.variable(16653)).toBe(0);
  });

  test('Helio en la Columna Lanza deja a Dialga esperando: cada uno lo pelea en su partida', () => {
    const s = start();
    s.readyFor('cyrus-spear-pillar');
    s.setFlag(190);
    s.story.catchUp(['cyrus-spear-pillar']);
    // 3 es a lo que vuelve el juego si pierdes contra Dialga; vencerlo o capturarlo la deja en 4.
    expect(s.variable(16536)).toBe(3);
    expect([486, 487, 488, 483, 190].map(s.flag)).toEqual([1, 1, 1, 1, 0]);
  });

  test('a quien ya ha pasado de Dialga no se le toca nada', () => {
    const s = start();
    s.setVar(16536, 4);
    expect(s.beaten()).toEqual(['cyrus-spear-pillar']);
    expect(s.story.catchUp(['cyrus-spear-pillar'])).toEqual([]);
    expect(s.variable(16536)).toBe(4);
  });
});

describe('la escena de la puerta del gimnasio', () => {
  const EXITS = [
    ['gym-maylene', VEILSTONE_GYM, 132, MAYLENE, 16666, 1, [454], 'el gimnasio de Ciudad Rocavelo'],
    ['gym-fantina', HEARTHOME_GYM, 86, FANTINA, 16593, 1, [456], 'el gimnasio de Ciudad Corazón'],
    ['gym-byron', CANALAVE_GYM, 33, BYRON, 16504, 2, [464, 468, 469, 470], 'el gimnasio de Ciudad Canal'],
  ] as const;

  test.each(EXITS)('%s: espera a que entres en su gimnasio, y se dice', (key, gym, city, leader, id, value, appear, place) => {
    const s = start();
    s.readyFor(key);
    appear.forEach((f) => s.setFlag(f));
    const before = s.variable(id);
    const [gift] = s.story.catchUp([key]);
    for (const map of [ROUTE, city]) {
      s.goTo(map);
      s.story.catchUp([]);
      expect(s.variable(id)).toBe(before);
      expect(appear.map(s.flag)).toEqual(appear.map(() => 1));
      expect(s.story.pending!()).toEqual([{ boss: gift.boss, place }]);
      expect(s.flag(trainerFlag(leader))).toBe(1);
    }
    s.goTo(gym);
    s.story.catchUp([]);
    expect(s.variable(id)).toBe(value);
    expect(appear.map(s.flag)).toEqual(appear.map(() => 0));
    expect(s.story.pending!()).toEqual([]);
    expect(s.flag(trainerFlag(leader))).toBe(0);
  });

  test('Mananti no deja ninguna: en Diamante, nada salta al salir de su gimnasio', () => {
    const s = start();
    s.story.catchUp(['gym-wake']);
    expect(s.variable(16508)).toBe(1);
    expect(s.story.pending!()).toEqual([]);
  });
});

describe('los entrenadores corrientes', () => {
  test('son 403: los de Platino y las dos del gimnasio de Fantina que allí no están', () => {
    const platinum = storyTables(dataFor('platinum'), texts.es)!.trainers;
    expect(tables.trainers.size).toBe(403);
    expect([...tables.trainers].filter((t) => !platinum.has(t))).toEqual([266, 330]);
    for (const leader of [ROARK, GARDENIA, MAYLENE, WAKE, FANTINA, BYRON, CANDICE, VOLKNER]) expect(tables.trainers.has(leader), String(leader)).toBe(false);
  });

  test('se comparten, y los que no lo son no tocan nada', () => {
    const s = start();
    s.story.catchUp([], [4, 846]);
    expect(s.story.trainers()).toEqual([4, 846]);
    const write = vi.spyOn(s.game.memory, 'write');
    s.story.catchUp([], [246, 259, 847, -1]);
    expect(write).not.toHaveBeenCalled();
  });
});

describe('los datos', () => {
  test('ninguno se sale de la partida, ni se pone y se quita a la vez', () => {
    for (const b of tables.bosses)
      for (const c of [b, ...(b.steps ?? []), ...(b.exit ? [b.exit] : [])]) {
        for (const f of [...(c.set ?? []), ...(c.clear ?? [])]) expect(f > 0 && f < 2912, `${b.key}: ${f}`).toBe(true);
        for (const [id] of c.vars ?? []) expect(id >= 0x4000 && id < 0x4000 + 288, `${b.key}: ${id}`).toBe(true);
        expect((c.set ?? []).filter((f) => c.clear?.includes(f))).toEqual([]);
      }
  });

  test('ningún jefe se da en un mapa cuya escena deja lista', () => {
    // Las escenas que saltan por casilla o al entrar, de los datos de los mapas de la ROM: [mapa, variable, valor]. Solo las
    // de variables que toca algún jefe. Lo de `exit` no cuenta: solo se pone dentro del sitio.
    const SCENES: [number, number, number][] = [
      [3, 16503, 0],
      [3, 16503, 1],
      [3, 16503, 3],
      [3, 16624, 0], // Ciudad Jubileo
      [33, 16504, 0],
      [33, 16504, 2],
      [33, 16504, 4], // Ciudad Canal
      [45, 16505, 0],
      [45, 16505, 2], // Ciudad Pirita
      [86, 16507, 1],
      [86, 16593, 1], // Ciudad Corazón
      [132, 16509, 0],
      [132, 16666, 1], // Ciudad Rocavelo
      [150, 16510, 0],
      [150, 16510, 1], // Ciudad Marina
      [175, 16623, 0], // la entrada de la Liga
      [201, 16591, 0],
      [201, 16591, 1], // la central del Valle Eólico
      [220, 16536, 0],
      [220, 16536, 1],
      [220, 16536, 2],
      [220, 16536, 3],
      [220, 16536, 5], // la Columna Lanza
      [308, 16598, 0], // la Base Galaxia
      [312, 16535, 0], // el Lago Veraz
      [318, 16595, 1], // el Lago Agudeza
      [344, 16520, 0], // la Ruta 203
      [347, 16521, 0],
      [347, 16521, 1], // la Ruta 205
    ];
    for (const b of tables.bosses) {
      for (const c of [...(b.steps ?? []), b])
        for (const [id, value] of c.vars ?? [])
          for (const [map] of SCENES.filter(([, v, x]) => v === id && x === value)) expect(b.awayFrom, `${b.key} en el mapa ${map}`).toContain(map);
      for (const [id, value] of b.exit?.vars ?? []) expect(SCENES.filter(([m, v, x]) => m === b.exit!.map && v === id && x === value)).toEqual([]);
    }
  });
});
