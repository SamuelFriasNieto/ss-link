import { isUnavailable } from '@ss-link/core';
import { describe, expect, test } from 'vitest';
import { GAME_DATA, ORAS } from '../test/fake-game';
import { FakeMap } from '../test/fake-map';
import { FakeStory } from '../test/fake-story';
import { texts } from '../texts';
import { loadVersions } from '../versions';
import { ORAS_BOSSES, ORAS_TRAINERS } from './oras';
import { createStory } from './story';

/** Los bolsillos, por su sitio en el archivo. */
const [ITEMS, KEY, MACHINES, MEDICINE, BERRIES] = [0x400, 0xa40, 0xbc0, 0xd70, 0xe70];
const SAPPHIRE = loadVersions().find((v) => v.id === 'alpha-sapphire-eu')!;
/** Un mapa donde no pasa nada de ningún líder: la Ruta 101. */
const QUIET = 23;

const save = (name?: string) => new FakeStory(name, undefined, 'oras');
const isMachine = (item: number) => item >= 328 && item <= 425;
/** Una partida que ha llegado hasta ese jefe. */
function upTo(key: string, story = save()) {
  for (const c of ORAS_BOSSES.find((b) => b.key === key)!.ready ?? []) {
    if ('var' in c) story.variable(c.var, c.min);
    if ('badge' in c) story.badge(c.badge);
    if ('flag' in c) story.flag(c.flag);
    if ('item' in c) story.item(isMachine(c.item) ? MACHINES : KEY, 0, c.item);
  }
  return story;
}
function playing(played: FakeStory, version = ORAS) {
  const game = new FakeMap(version);
  let file: Uint8Array | null = null;
  const story = createStory({ memory: game.memory, region: 'main', version, texts: texts.es }, () => file);
  played.play(game, GAME_DATA);
  const goTo = (map: number) => game.enter({ map, x: 10, y: 10 });
  goTo(QUIET);
  return {
    story,
    goTo,
    now: () => FakeStory.now(game, GAME_DATA, 'oras'),
    save: (s: FakeStory) => void (file = s.file()),
    keys() {
      const beaten = story.beaten();
      return isUnavailable(beaten) ? beaten.reason : beaten.map((b) => b.key);
    },
  };
}

test('Rubí Omega y Zafiro Alfa son otra historia que X e Y', () => {
  expect(playing(new FakeStory('Aura', 0xfedc_ba98, 'oras')).story.run()).toEqual({ story: 'oras', name: 'Aura', trainerId: 0xfedc_ba98 });
});

test('lo vencido se lee de la partida en marcha y de la guardada', () => {
  const s = playing(save().badge(0).badge(6).trainer(7).trainer(561));
  expect(s.story.beaten()).toEqual([
    { key: 'gym-roxanne', name: 'Petra' },
    { key: 'gym-tate-liza', name: 'Vito y Leti' },
  ]);
  expect(s.story.trainers()).toEqual([7]); // 561 es Petra
  s.save(save().badge(0));
  expect(s.story.saved()).toEqual({ beaten: [{ key: 'gym-roxanne', name: 'Petra' }], trainers: [] });
});

describe('dar un líder', () => {
  test('la medalla, la MT, su gimnasio y lo que deja el juego, una sola vez', () => {
    const s = playing(save().flag(1019).badge(0));
    expect(s.story.catchUp(['gym-brawly'])).toEqual([{ boss: { key: 'gym-brawly', name: 'Marcial' }, got: ['la Medalla Puño', 'la MT08'] }]);
    const now = s.now();
    expect(now.badges).toBe(0b11);
    expect([713, 1018, 1019].map(now.hasFlag)).toEqual([1, 1, 0]);
    expect([56, 59, 60, 563].map(now.hasBeaten)).toEqual([1, 1, 1, 1]);
    expect(now.value(16563)).toBe(1);
    expect(now.pocket(MACHINES)).toEqual([[335, 1]]);
    expect(s.story.catchUp(['gym-brawly'])).toEqual([]);
  });

  test('la escena de la puerta espera a que entre en el gimnasio', () => {
    const s = playing(upTo('gym-roxanne', save().flag(625).flag(626)));
    expect(s.story.catchUp(['gym-roxanne'])).toHaveLength(1);
    expect(s.story.pending!()).toEqual([{ boss: { key: 'gym-roxanne', name: 'Petra' }, place: 'el gimnasio de Ciudad Férrica' }]);
    s.goTo(16);
    s.story.catchUp([]);
    expect([s.now().value(16511), s.now().hasFlag(625)]).toEqual([1, 1]);
    s.goTo(441);
    s.story.catchUp([]);
    expect([s.now().value(16511), s.now().hasFlag(625), s.now().hasFlag(626)]).toEqual([2, 0, 0]);
    expect(s.story.pending!()).toEqual([]);
  });

  test('a Vito y Leti no se les da por vencidos hasta que se abre el paso a su isla', () => {
    const s = playing(save());
    expect(s.story.catchUp(['gym-tate-liza'])).toEqual([]);
    const after = playing(save().flag(672));
    expect(after.story.catchUp(['gym-tate-liza'])).toHaveLength(1);
  });

  test('Ciudad Malvalona solo recibe a quien toca: el que viene con la tercera medalla', () => {
    for (const [step, hidden] of [
      [1, 1],
      [2, 0],
      [3, 1],
    ]) {
      const s = playing(upTo('gym-wattson', save().flag(833).variable(16597, step)));
      expect(s.story.catchUp(['gym-wattson'])).toHaveLength(1);
      expect(s.now().hasFlag(833), String(step)).toBe(hidden);
    }
  });

  test('Plubio da la MO de Cascada, y sin sitio para ella espera', () => {
    const s = playing(upTo('gym-wallace'));
    expect(s.story.catchUp(['gym-wallace'])[0].got).toEqual(['la Medalla Lluvia', 'la MO05 (Cascada)']);
    expect(s.now().pocket(MACHINES)).toEqual([[424, 1]]);
    const full = upTo('gym-wallace');
    for (let i = 0; i < 108; i++) full.item(MACHINES, i, 328);
    expect(playing(full).story.catchUp(['gym-wallace'])).toEqual([]);
  });

  test('la mochila es la suya: con la MO de Buceo y los objetos nuevos, también se da', () => {
    const s = playing(save().item(ITEMS, 0, 4, 9).item(KEY, 0, 719).item(MACHINES, 0, 737).item(MEDICINE, 0, 17, 3).item(BERRIES, 0, 149, 2));
    expect(s.story.catchUp(['gym-brawly'])).toHaveLength(1);
    expect(s.now().pocket(MACHINES)).toEqual([
      [737, 1],
      [335, 1],
    ]);
    const wrong = playing(save().item(MEDICINE, 0, 155));
    expect(wrong.story.catchUp(['gym-brawly'])).toEqual([]);
  });
});

describe('el rival, Blasco y los equipos', () => {
  test('ganar a Blasco en Ciudad Malvalona da Golpe Roca, y con él ya se puede dar a Erico', () => {
    const s = playing(upTo('wally-mauville', save().flag(519)));
    const gifts = s.story.catchUp(['wally-mauville', 'gym-wattson']);
    expect(gifts.map((g) => g.boss.name)).toEqual(['Blasco en Ciudad Malvalona', 'Erico']);
    expect(gifts[0].got).toEqual(['la MO06 (Golpe Roca)']);
    expect([662, 663, 519].map(s.now().hasFlag)).toEqual([1, 1, 0]);
    expect(s.now().value(16453)).toBe(3);
  });

  test('el prisma y las marcas son los del juego que lo recibe, y el prisma va con los objetos', () => {
    for (const [version, orb, name, mine, other] of [
      [ORAS, 535, 'el Prisma Azul', 968, 969],
      [SAPPHIRE, 534, 'el Prisma Rojo', 969, 968],
    ] as const) {
      const s = playing(upTo('team-mt-pyre'), version);
      expect(s.story.catchUp(['team-mt-pyre'])[0].got).toEqual([name]);
      expect(s.now().pocket(ITEMS)).toEqual([[orb, 1]]);
      expect(s.now().pocket(KEY)).toEqual([]);
      expect([mine, other].map(s.now().hasFlag)).toEqual([1, 0]);
    }
  });

  test('sin sitio para el prisma entre los objetos, espera', () => {
    const full = upTo('team-mt-pyre');
    for (let i = 0; i < 400; i++) full.item(ITEMS, i, 4);
    expect(playing(full).story.catchUp(['team-mt-pyre'])).toEqual([]);
  });

  test('la guarida es la del equipo de cada juego', () => {
    for (const [version, vars] of [
      [ORAS, [3, 0]],
      [SAPPHIRE, [0, 3]],
    ] as const) {
      const s = playing(upTo('team-hideout'), version);
      expect(s.story.catchUp(['team-hideout'])).toHaveLength(1);
      expect([16569, 16570].map(s.now().value)).toEqual(vars);
      expect(s.keys()).toContain('team-hideout');
    }
  });

  test('en Ciudad Calagua, el rival cambia un Meteorito por otro, sin dejar hueco', () => {
    const s = playing(save().variable(16530, 2).item(KEY, 0, 719).item(KEY, 1, 751).item(KEY, 2, 471));
    expect(s.story.catchUp(['rival-lilycove'])).toHaveLength(1);
    expect(s.now().pocket(KEY)).toEqual([
      [719, 1],
      [471, 1],
      [771, 1],
    ]);
    const without = playing(save().variable(16530, 2));
    expect(without.story.catchUp(['rival-lilycove'])).toEqual([]);
  });

  test('la Piedra Alba no hace falta: sin sitio, Blasco se da igual', () => {
    const full = upTo('wally-victory-road');
    for (let i = 0; i < 400; i++) full.item(ITEMS, i, 4);
    expect(playing(full).story.catchUp(['wally-victory-road'])[0].got).toEqual([]);
    expect(playing(upTo('wally-victory-road')).story.catchUp(['wally-victory-road'])[0].got).toEqual(['una Piedra Alba']);
  });
});

test('un entrenador corriente se da por vencido; uno de la historia, no', () => {
  const s = playing(save());
  s.story.catchUp([], [7, 561, 944]);
  expect([7, 561, 944].map(s.now().hasBeaten)).toEqual([1, 0, 0]);
});

describe('las tablas', () => {
  test.each(ORAS_BOSSES.map((b) => [b.key, b] as const))('%s espera a su momento, no se da donde está y queda vencido', (key, b) => {
    if (b.ready) expect(playing(save()).story.catchUp([key])).toEqual([]);
    const s = playing(upTo(key));
    expect(s.keys()).not.toContain(key);
    for (const map of b.awayFrom) {
      s.goTo(map);
      expect(s.story.catchUp([key]), `en ${map}`).toEqual([]);
    }
    s.goTo(QUIET);
    expect(s.story.catchUp([key]).map((g) => g.boss.key)).toEqual([key]);
    expect(s.keys()).toContain(key);
  });

  test('van en el orden de la historia', () => {
    expect(ORAS_BOSSES.map((b) => b.key)).toEqual([
      'rival-route-103',
      'gym-roxanne',
      'gym-brawly',
      'rival-route-110',
      'wally-mauville',
      'gym-wattson',
      'team-meteor-falls',
      'team-mt-chimney',
      'gym-flannery',
      'gym-norman',
      'team-weather-institute',
      'rival-route-119',
      'gym-winona',
      'rival-lilycove',
      'team-mt-pyre',
      'team-hideout',
      'gym-tate-liza',
      'gym-wallace',
      'wally-victory-road',
    ]);
  });

  test('lo propio de cada juego tiene su pareja en el otro', () => {
    const own = ORAS_BOSSES.filter((b) => b.editions);
    expect(own).toHaveLength(4);
    for (const b of own) expect(Object.keys(b.editions!).sort(), b.key).toEqual(['alpha-sapphire', 'omega-ruby']);
  });

  test('están los ocho líderes, y ningún combate de la historia entre los entrenadores corrientes', () => {
    expect(ORAS_BOSSES.flatMap((b) => (b.badge ? [b.badge.bit] : []))).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
    for (const n of [
      1, 6, 289, 297, 518, 688, 903, 691, 902, 231, 236, 690, 693, 292, 300, 527, 532, 684, 695, 685, 696, 583, 561, 563, 567, 569, 570, 571, 552, 572, 944,
    ])
      expect(ORAS_TRAINERS.has(n), String(n)).toBe(false);
  });

  test('lo que guarda la escena de una puerta no es ningún entrenador que esté en el juego', () => {
    const markers = ORAS_BOSSES.flatMap((b) => (b.exit ? [b.exit.leader] : []));
    expect(new Set(markers).size).toBe(4);
    for (const n of markers) expect(ORAS_TRAINERS.has(n) || ORAS_BOSSES.some((b) => b.gym?.includes(n)), String(n)).toBe(false);
  });

  test('ningún jefe se da en el mapa donde salta una escena que deja lista', () => {
    // De los mapas de la ROM: variable, valor y mapa de las escenas que saltan al entrar o al pisar una casilla.
    const scenes = [
      [16509, 1, 7],
      [16539, 2, 10],
      [16630, 1, 85],
      [16521, 1, 46],
      [16525, 3, 14],
      [16527, 4, 445],
      [16530, 1, 50],
      [16547, 1, 17],
      [16547, 2, 48],
    ];
    for (const b of ORAS_BOSSES)
      for (const [id, value] of b.vars ?? []) for (const [v, x, map] of scenes) if (v === id && x === value) expect(b.awayFrom, b.key).toContain(map);
  });
});
