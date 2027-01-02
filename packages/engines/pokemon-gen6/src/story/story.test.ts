import { isUnavailable } from '@ss-link/core';
import { describe, expect, test } from 'vitest';
import { GAME_DATA } from '../test/fake-game';
import { FakeMap } from '../test/fake-map';
import { FakeStory } from '../test/fake-story';
import { texts } from '../texts';
import { loadVersions } from '../versions';
import { BOSSES } from './bosses';
import { createStory } from './story';
import { TRAINERS } from './trainers';

function open(code = 'EK2A') {
  const game = new FakeMap();
  let file: Uint8Array | null = null;
  const version = loadVersions().find((v) => v.gameCode === code)!;
  const story = createStory({ memory: game.memory, region: 'main', version, texts: texts.es }, () => file);
  const keys = () => {
    const now = story.beaten();
    return isUnavailable(now) ? now.reason : now.map((b) => b.key as string);
  };
  return {
    game,
    story,
    keys,
    play: (s: FakeStory) => s.play(game, GAME_DATA),
    save: (s: FakeStory | Uint8Array | null) => void (file = s instanceof FakeStory ? s.file() : s),
  };
}

test('X e Y son la misma historia, y la partida es de su entrenador', () => {
  for (const code of ['EKJA', 'EK2A']) {
    const { story, play } = open(code);
    play(new FakeStory('Lía', 0xfedc_ba98));
    expect(story.run()).toEqual({ story: 'xy', name: 'Lía', trainerId: 0xfedc_ba98 });
  }
});

test('un nombre de doce letras se lee entero', () => {
  const { story, play } = open();
  play(new FakeStory('ABCDEFGHIJKL'));
  expect(story.run()).toMatchObject({ name: 'ABCDEFGHIJKL' });
});

test('los símbolos propios de la consola que lleva un nombre se leen como los de siempre', () => {
  const { story, play } = open();
  play(new FakeStory('\ue08fUU\ue08e'));
  expect(story.run()).toMatchObject({ name: '♀UU♂' });
});

test('sin partida, sin entrenador o en otro programa no se sabe', () => {
  const { game, story, play } = open();
  play(new FakeStory(''));
  expect(story.run()).toMatchObject({ unavailable: true });
  play(new FakeStory());
  game.otherProgram();
  expect(story.beaten()).toMatchObject({ unavailable: true });
  game.reset();
  expect(story.saved()).toMatchObject({ unavailable: true, reason: expect.stringContaining('título') });
});

test('los líderes vencidos son sus medallas, en el orden de la historia', () => {
  const { story, keys, play } = open();
  play(new FakeStory());
  expect(keys()).toEqual([]);
  play(new FakeStory().badge(2).badge(0));
  expect(story.beaten()).toEqual([
    { key: 'gym-viola', name: 'Violeta' },
    { key: 'gym-korrina', name: 'Corelia' },
  ]);
  const all = new FakeStory();
  for (let bit = 0; bit < 8; bit++) all.badge(bit);
  play(all);
  expect(keys()).toEqual(['gym-viola', 'gym-grant', 'gym-korrina', 'gym-ramos', 'gym-clemont', 'gym-valerie', 'gym-olympia', 'gym-wulfric']);
});

test('de los entrenadores vencidos, solo los corrientes', () => {
  const { story, play } = open();
  // 6 es Violeta, y 508 solo sale después de la Liga.
  play(new FakeStory().trainer(1).trainer(6).trainer(39).trainer(508).trainer(603));
  expect(story.trainers()).toEqual([1, 39, 603]);
});

test('lo guardado es lo del archivo, y tras guardar otra vez, lo último', () => {
  const { story, play, save } = open();
  play(new FakeStory().badge(0).badge(1).trainer(39));
  save(new FakeStory().badge(0));
  expect(story.saved()).toEqual({ beaten: [{ key: 'gym-viola', name: 'Violeta' }], trainers: [] });
  save(new FakeStory().badge(0).badge(1).trainer(39));
  expect(story.saved()).toMatchObject({ beaten: [{ key: 'gym-viola' }, { key: 'gym-grant' }], trainers: [39] });
});

test('guardado por otro entrenador, vacío o a medias, no hay nada; sin archivo, no se sabe', () => {
  const { story, play, save } = open();
  play(new FakeStory().badge(0));
  const nothing = { beaten: [], trainers: [] };
  save(new FakeStory('Teo').badge(0));
  expect(story.saved()).toEqual(nothing);
  save(new Uint8Array(0x65600));
  expect(story.saved()).toEqual(nothing);
  const half = new FakeStory().badge(0).file();
  half[0x4210] ^= 1; // otro byte del bloque de las medallas: su suma ya no cuadra
  save(half);
  expect(story.saved()).toEqual(nothing);
  save(null);
  expect(story.saved()).toMatchObject({ unavailable: true });
});

/** Los bolsillos, por su sitio en el archivo. */
const [ITEMS, KEY, MACHINES, MEDICINE, BERRIES] = [0x400, 0xa40, 0xbc0, 0xd68, 0xe68];
const byKey = (key: string) => BOSSES.find((b) => b.key === key)!;
/** Una partida que ha llegado hasta ese jefe. */
function upTo(key: string, save = new FakeStory()) {
  for (const c of byKey(key).ready ?? []) {
    if ('var' in c) save.variable(c.var, c.min);
    if ('badge' in c) save.badge(c.badge);
  }
  return save;
}
function playing(save: FakeStory) {
  const s = open();
  s.play(save);
  const goTo = (map: number) => s.game.enter({ map, x: 10, y: 10 });
  return { ...s, now: () => FakeStory.now(s.game, GAME_DATA), goTo };
}

describe('dar un jefe', () => {
  test('un líder: la medalla, la MT, su gimnasio y lo que deja el juego, una sola vez', () => {
    const s = playing(new FakeStory().flag(717).badge(5));
    expect(s.story.catchUp(['gym-viola'])).toEqual([{ boss: { key: 'gym-viola', name: 'Violeta' }, got: ['la Medalla Insecto', 'la MT83'] }]);
    const now = s.now();
    expect(now.badges).toBe(0b100001);
    expect([617, 717].map(now.hasFlag)).toEqual([1, 0]);
    expect([39, 40, 48, 6].map(now.hasBeaten)).toEqual([1, 1, 1, 0]);
    expect([16610, 16634].map(now.value)).toEqual([1, 1]);
    expect(now.pocket(MACHINES)).toEqual([[410, 1]]);
    expect(s.story.catchUp(['gym-viola'])).toEqual([]);
  });

  test('la escena de la puerta espera a que entre en el gimnasio', () => {
    const s = playing(upTo('gym-olympia', new FakeStory().flag(748).flag(1032)));
    expect(s.story.catchUp(['gym-olympia'])).toHaveLength(1);
    expect(s.story.pending!()).toEqual([{ boss: { key: 'gym-olympia', name: 'Ástrid' }, place: 'el gimnasio de Ciudad Fluxus' }]);
    expect([s.now().value(16555), s.now().hasFlag(748), s.now().hasFlag(1032)]).toEqual([2, 1, 0]);
    s.goTo(211);
    s.story.catchUp([]);
    expect(s.now().value(16555)).toBe(2);
    s.goTo(215);
    s.story.catchUp([]);
    expect([s.now().value(16555), s.now().hasFlag(748), s.now().hasBeaten(25)]).toEqual([3, 0, 0]);
    expect(s.story.pending!()).toEqual([]);
  });

  test.each([
    ['gym-viola', 56],
    ['gym-grant', 160],
    ['gym-korrina', 175],
    ['gym-ramos', 191],
    ['gym-clemont', 78],
    ['gym-valerie', 203],
    ['gym-olympia', 215],
    ['gym-wulfric', 226],
  ])('%s llega también a quien está con él en su sala, y allí no queda nada pendiente', (key, map) => {
    const s = playing(upTo(key));
    s.goTo(map);
    expect(s.story.catchUp([key]).map((g) => g.boss.key)).toEqual([key]);
    expect(s.keys()).toContain(key);
    expect(s.story.pending!()).toEqual([]);
    for (const [id, value] of byKey(key).exit?.vars ?? []) expect(s.now().value(id)).toBe(value);
  });

  test('una variable que ya va más allá no baja', () => {
    const s = playing(new FakeStory().variable(16543, 6));
    expect(s.story.catchUp(['gym-grant'])).toHaveLength(1);
    expect(s.now().value(16543)).toBe(6);
  });

  test('con un evento en marcha, o sin mapa, no se escribe nada', () => {
    const s = playing(new FakeStory());
    s.game.event(true);
    expect(s.story.catchUp(['gym-viola'], [1])).toEqual([]);
    s.game.event(false);
    s.game.modules('DllBattle');
    expect(s.story.catchUp(['gym-viola'], [1])).toEqual([]);
    expect([s.now().badges, s.now().hasBeaten(1)]).toEqual([0, 0]);
    s.game.modules('DllField');
    expect(s.story.catchUp(['gym-viola'], [1, 508])).toHaveLength(1);
    expect([1, 508].map(s.now().hasBeaten)).toEqual([1, 0]);
  });

  test('de la memoria del juego solo cambia lo suyo', () => {
    const s = playing(new FakeStory());
    const writes: [number, number][] = [];
    const { write } = s.game.memory;
    s.game.memory.write = (region, address, data) => (writes.push([address - GAME_DATA, data.length]), write(region, address, data));
    s.story.catchUp([], [1]);
    expect(writes).toEqual([[0x1343c + (1741 >> 3), 1]]);
    s.story.catchUp([], [1]);
    expect(writes).toHaveLength(1);
  });
});

describe('la mochila', () => {
  test('las MT nuevas van al final, como las deja el juego', () => {
    const s = playing(upTo('gym-korrina', new FakeStory().item(MACHINES, 0, 328).item(MACHINES, 1, 618).item(MACHINES, 2, 694).item(MACHINES, 3, 420)));
    expect(s.story.catchUp(['gym-korrina', 'gym-viola']).map((g) => g.got[1])).toEqual(['la MT83', 'la MT98']);
    expect(
      s
        .now()
        .pocket(MACHINES)
        .map(([item]) => item),
    ).toEqual([328, 618, 694, 420, 410, 692]);
  });

  test('una MT que ya se tiene no se repite', () => {
    const s = playing(new FakeStory().item(MACHINES, 0, 410));
    expect(s.story.catchUp(['gym-viola'])[0].got).toEqual(['la Medalla Insecto']);
    expect(s.now().pocket(MACHINES)).toEqual([[410, 1]]);
  });

  test('la fábrica da la Master Ball y la Maxipepita, y si una no cabe, la otra', () => {
    const s = playing(upTo('poke-ball-factory', new FakeStory().item(ITEMS, 0, 4, 9)));
    expect(s.story.catchUp(['poke-ball-factory'])[0].got).toEqual(['una Master Ball', 'una Maxipepita']);
    expect(s.now().pocket(ITEMS)).toEqual([
      [4, 9],
      [1, 1],
      [581, 1],
    ]);
    const full = playing(upTo('poke-ball-factory', new FakeStory().item(ITEMS, 0, 1, 999)));
    expect(full.story.catchUp(['poke-ball-factory'])[0].got).toEqual(['una Maxipepita']);
    expect(full.now().pocket(ITEMS)).toEqual([
      [1, 999],
      [581, 1],
    ]);
  });

  test('las medicinas van a su bolsillo, y se suman a las que haya', () => {
    const s = playing(upTo('aliana-power-plant', new FakeStory().item(MEDICINE, 0, 17, 3).item(MEDICINE, 1, 23, 4)));
    expect(s.story.catchUp(['aliana-power-plant'])[0].got).toEqual(['2 Restaurar Todo']);
    expect(s.now().pocket(MEDICINE)).toEqual([
      [17, 3],
      [23, 6],
    ]);
  });

  test('sin sitio para la Llave Ascensor o la MO05, el jefe espera: sin ellas no se sigue', () => {
    for (const [key, item, pocket, slots, filler] of [
      ['mable-labs', 700, KEY, 96, 442],
      ['friends-route-19', 424, MACHINES, 106, 328],
    ] as const) {
      const full = upTo(key);
      for (let i = 0; i < slots; i++) full.item(pocket, i, filler);
      expect(playing(full).story.catchUp([key]), key).toEqual([]);
      const s = playing(upTo(key));
      expect(s.story.catchUp([key])).toHaveLength(1);
      expect(s.now().pocket(pocket)).toEqual([[item, 1]]);
    }
  });

  test('si en un bolsillo hay algo que no es suyo, no se da nada', () => {
    for (const [pocket, item] of [
      [MACHINES, 17],
      [KEY, 328],
      [BERRIES, 328],
      [MEDICINE, 155],
      [ITEMS, 420],
    ]) {
      const s = playing(new FakeStory().item(pocket, 0, item));
      expect(s.story.catchUp(['gym-viola'])).toEqual([]);
      expect(s.now().badges).toBe(0);
    }
  });
});

describe('las tablas', () => {
  test.each(BOSSES.map((b) => [b.key, b] as const))('%s espera a su momento, no se da donde está y queda vencido', (key, b) => {
    if (b.ready) expect(playing(new FakeStory()).story.catchUp([key])).toEqual([]);
    const s = playing(upTo(key));
    expect(s.keys()).not.toContain(key);
    for (const map of b.awayFrom) {
      s.goTo(map);
      expect(s.story.catchUp([key]), `en ${map}`).toEqual([]);
    }
    s.goTo(259);
    expect(s.story.catchUp([key]).map((g) => g.boss.key)).toEqual([key]);
    expect(s.keys()).toContain(key);
  });

  test('las claves no se repiten y ningún combate de la historia está entre los entrenadores corrientes', () => {
    expect(new Set(BOSSES.map((b) => b.key)).size).toBe(26);
    expect(BOSSES.filter((b) => b.badge).map((b) => b.badge!.bit)).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
    for (const n of [6, 21, 22, 23, 24, 25, 26, 76, 175, 187, 188, 269, 276, 303, 328, 344, 526, 573, 581, 613]) expect(TRAINERS.has(n), String(n)).toBe(false);
  });

  test('ningún jefe se da en el mapa donde salta una escena que deja lista', () => {
    // De los mapas de la ROM: variable, valor y mapa de las escenas que saltan al entrar o al pisar una casilla.
    const scenes = [
      [16610, 1, 55],
      [16509, 1, 262],
      [16544, 1, 268],
      [16543, 1, 21],
      [16543, 2, 21],
      [16543, 3, 21],
      [16543, 5, 21],
      [16543, 6, 21],
      [16543, 8, 21],
      [16542, 1, 181],
      [16542, 5, 181],
      [16542, 7, 181],
      [16542, 8, 181],
      [16542, 9, 181],
      [16535, 1, 172],
      [16535, 2, 172],
      [16535, 9, 172],
      [16524, 2, 188],
      [16533, 1, 272],
      [16632, 1, 189],
      [16529, 1, 337],
      [16532, 1, 272],
      [16578, 9, 78],
      [16581, 3, 69],
      [16545, 1, 273],
      [16545, 2, 273],
      [16545, 4, 273],
      [16627, 1, 203],
      [16547, 1, 200],
      [16548, 2, 309],
      [16549, 3, 310],
      [16554, 1, 278],
      [16555, 1, 211],
      [16555, 3, 211],
      [16555, 5, 211],
      [16565, 2, 222],
    ];
    for (const b of BOSSES)
      for (const [id, value] of b.vars ?? [])
        for (const [v, x, map] of scenes) {
          // La casilla de la sala de Valeria: el juego la deja lista ahí mismo, con el jugador dentro.
          if (b.key === 'gym-valerie' && map === 203) continue;
          if (v === id && x === value) expect(b.awayFrom, b.key).toContain(map);
        }
  });
});
