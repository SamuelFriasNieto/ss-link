import type { StatSet } from '@ss-link/family-pokemon';
import { describe, expect, test } from 'vitest';
import { type Fighter, Gains, parseYield, type Yield } from './gains';
import { type GamePacket, PACKET } from './wire';

const none: StatSet = { hp: 0, atk: 0, def: 0, spe: 0, spa: 0, spd: 0 };
const fighter = (over: Partial<Fighter> = {}): Fighter => ({ item: 0, evs: none, level: 13, traded: 'no', ...over });
const order = (battler: number, what: number, slot = 0): GamePacket => {
  const data = new Uint8Array(28);
  [data[0], data[1], data[2], data[4], data[16]] = [1, battler, 24, what, slot];
  return { from: 0, type: PACKET.action, data };
};
const show = (battler: number, slot = 0) => order(battler, 4, slot);
// Un salvaje no sale de una Ball: tiene su propia orden, con otros datos (en el 16, una estadística y no un hueco).
const appear = (battler: number) => order(battler, 2, 35);
const faint = (battler: number) => order(battler, 26);
// Un rival de nivel 7 que da 100: el total son 100 puntos, y 150 por ser de un entrenador.
const FOE: Yield = { exp: 100, evs: { ...none, atk: 2 } };

const fight = (team: Fighter[], orders: GamePacket[], side = 0, gives = FOE) => {
  const gains = new Gains(
    side,
    team,
    () => ({ species: 69, level: 7 }),
    () => gives,
  );
  orders.forEach((o) => gains.see(o));
  return gains;
};
const exp = (...a: Parameters<typeof fight>) =>
  fight(...a)
    .list()
    .map((g) => g.exp);

test.each([
  [0, 0],
  [1, 2],
])('siendo el jugador %i, cuenta quien tiene él en el campo', (side, battler) => {
  expect(exp([fighter()], [show(1), show(3), show(0), show(2), faint(1)], side)).toEqual([150]);
  expect(exp([fighter(), fighter()], [show(1), show(battler, 1), faint(1)], side)).toEqual([0, 150]);
});

describe('el reparto', () => {
  test('entre los que se han enfrentado a ese rival', () => {
    expect(exp([fighter(), fighter(), fighter()], [show(1), show(0, 0), show(0, 1), faint(1)])).toEqual([75, 75, 0]);
  });

  test('quien ya se había ido cuando salió, no', () => {
    expect(exp([fighter(), fighter()], [show(1), show(0, 0), show(0, 1), faint(1), show(1, 1), faint(1)])).toEqual([75, 75 + 150]);
  });

  test('un debilitado no gana nada, y los demás se lo reparten', () => {
    expect(exp([fighter(), fighter()], [show(1), show(0, 0), faint(0), show(0, 1), faint(1)])).toEqual([0, 150]);
  });

  test('con Repartir Experiencia, la mitad es para quien lo lleva', () => {
    expect(exp([fighter(), fighter({ item: 216 })], [show(1), show(0), faint(1)])).toEqual([75, 75]);
  });

  test.each([
    ['con Huevo Suerte', { item: 231 }, 225],
    ['de otro entrenador', { traded: 'same-language' as const }, 225],
    ['y de otro idioma', { traded: 'other-language' as const }, 255],
    ['en el nivel 100', { level: 100 }, 0],
  ])('%s', (_what, over, expected) => {
    expect(exp([fighter(over)], [show(1), show(0), faint(1)])).toEqual([expected]);
  });

  test('lo que no es una orden del retado no cuenta', () => {
    expect(exp([fighter()], [show(1), show(0), { ...faint(1), from: 1 }])).toEqual([0]);
  });
});

describe('con una parte para el resto del equipo (ADR 0044)', () => {
  /** El segundo no sale a luchar; `rest` son los que ni siquiera han entrado en el combate. */
  const shared = (percent: number, team: Fighter[], rest: Fighter[], orders = [show(1), show(0), faint(1)]) => {
    const gains = new Gains(
      0,
      team,
      () => ({ species: 69, level: 7 }),
      () => FOE,
      rest,
      () => percent,
    );
    orders.forEach((o) => gains.see(o));
    return gains.list();
  };
  const points = (...a: Parameters<typeof shared>) => shared(...a).map((g) => g.exp);

  test('los que no luchan ganan su parte, también los que se quedan fuera, y los que luchan no pierden nada', () => {
    expect(points(50, [fighter(), fighter()], [fighter(), fighter()])).toEqual([150, 75, 75, 75]);
    expect(points(100, [fighter(), fighter()], [fighter()])).toEqual([150, 150, 150]);
  });

  test('la parte es de lo que gana cada uno de los que luchan', () => {
    expect(points(50, [fighter(), fighter(), fighter()], [fighter()], [show(1), show(0, 0), show(0, 1), faint(1)])).toEqual([75, 75, 37, 37]);
  });

  test('con sus propios extras, sin nada para los debilitados ni los de nivel 100', () => {
    expect(points(50, [fighter()], [fighter({ item: 231 }), fighter({ level: 100 })])).toEqual([150, 112, 0]);
    expect(points(50, [fighter(), fighter()], [], [show(1), show(0, 0), faint(0), show(0, 1), faint(1)])).toEqual([0, 150]);
  });

  test('si los que lucharon caen a la vez que el rival, es la parte del total, como en el juego', () => {
    const both = [show(1), show(0, 0), show(0, 1), faint(0), show(0, 0), faint(0), faint(1)];
    expect(points(50, [fighter(), fighter()], [fighter()], both)).toEqual([0, 0, 75]);
  });

  test('de un rival al que no se enfrentó ninguno de los míos, nada', () => {
    expect(points(50, [fighter()], [fighter()], [show(0), faint(0), show(1), faint(1)])).toEqual([0, 0]);
  });

  test('Repartir Experiencia no hace nada más', () => {
    expect(points(50, [fighter(), fighter({ item: 216 })], [fighter({ item: 216 })])).toEqual([150, 75, 75]);
  });

  test('los puntos de esfuerzo van enteros', () => {
    expect(shared(50, [fighter()], [fighter()])[1].evs).toEqual([0, 2, 0, 0, 0, 0]);
  });

  test('apagado, lo de siempre: quien se queda fuera no gana nada, ni con Repartir Experiencia', () => {
    expect(points(0, [fighter(), fighter()], [fighter({ item: 216 })])).toEqual([150, 0, 0]);
    expect(shared(0, [fighter()], [fighter()])[1].evs).toEqual([0, 0, 0, 0, 0, 0]);
  });
});

describe('los puntos de esfuerzo', () => {
  const evs = (over: Partial<Fighter>) => fight([fighter(over)], [show(1), show(0), faint(1)]).list()[0].evs;

  test.each([
    ['los que da el rival', {}, [0, 2, 0, 0, 0, 0]],
    ['el doble con Vestidura Firme', { item: 215 }, [0, 4, 0, 0, 0, 0]],
    ['4 más con un objeto recio', { item: 293 }, [0, 2, 0, 4, 0, 0]],
    ['sin pasar de 255', { evs: { ...none, atk: 254 } }, [0, 255, 0, 0, 0, 0]],
    ['ni de 510 en total', { evs: { ...none, hp: 255, spe: 254 } }, [255, 1, 0, 254, 0, 0]],
  ])('%s', (_what, over, expected) => {
    expect(evs(over)).toEqual(expected);
  });
});

test('el premio es doble si ha salido alguien con Moneda Amuleto', () => {
  const team = [fighter(), fighter({ item: 223 })];
  expect(fight(team, [show(0, 0)]).doublesPrize()).toBe(false);
  expect(fight(team, [show(0, 0), show(0, 1)]).doublesPrize()).toBe(true);
});

test('lo que da una especie sale de su ficha en la ROM', () => {
  // La de Bellsprout, tal como está en SoulSilver: da 84 puntos y 1 de Ataque.
  const bellsprout = Uint8Array.from([50, 75, 35, 40, 70, 30, 12, 3, 255, 84, 0x04, 0x00, 0, 0]);
  expect(parseYield(bellsprout)).toEqual({ exp: 84, evs: { ...none, atk: 1 } });
});

test.each([54, 61])('Totodile de nivel 2 con reparto completo y base %i se para en el nivel 3', (base) => {
  // Curva parabólica, de 9 a 57 puntos. El entrenador da 81 o 91 tras el multiplicador.
  const run = (expRoom?: number) => {
    const gains = new Gains(
      0,
      [fighter()],
      () => ({ species: 69, level: 7 }),
      () => ({ ...FOE, exp: base }),
      [fighter({ level: 2, expRoom: () => expRoom })],
      () => 100,
    );
    [show(0), show(1), show(3), faint(1), faint(3)].forEach((packet) => gains.see(packet));
    return gains.list()[1];
  };
  expect(run(48)).toEqual({ exp: 48, evs: [0, 2, 0, 0, 0, 0] });
  expect(run(0)).toEqual({ exp: 0, evs: [0, 0, 0, 0, 0, 0] });
  expect(run()).toEqual({ exp: 2 * Math.floor(base * 1.5), evs: [0, 4, 0, 0, 0, 0] });
});

test.each([0, 1])('en un reto doble reparte entre los dos del lado %i y conserva los cambios', (side) => {
  const gains = new Gains(
    side,
    [fighter(), fighter(), fighter()],
    () => ({ species: 69, level: 7 }),
    () => FOE,
    [],
    undefined,
    true,
  );
  const rival = 1 - side;
  [show(side), show(rival), show(side + 2, 1), show(rival + 2, 1), faint(rival + 2), show(side, 2), faint(side + 2), faint(rival)].forEach((o) => gains.see(o));
  expect(gains.list().map((g) => g.exp)).toEqual([150, 75, 75]);
});

describe('contra salvajes', () => {
  test.each([0, 1])('el jugador %i gana por los dos, sin el extra de los entrenadores', (side) => {
    expect(exp([fighter()], [appear(1), appear(3), show(0), show(2), faint(3), faint(1)], side)).toEqual([200]);
  });

  test('es el primero y único del equipo de su sitio', () => {
    const asked: number[][] = [];
    const gains = new Gains(
      0,
      [fighter()],
      (...at) => (asked.push(at), { species: 19, level: 7 }),
      () => FOE,
    );
    [appear(1), appear(3), show(0), faint(3)].forEach((o) => gains.see(o));
    expect(asked).toEqual([[3, 0]]);
  });

  test('por el que no cae (capturado, o se huye) no se gana', () => {
    expect(exp([fighter()], [appear(1), appear(3), show(0), faint(1)])).toEqual([100]);
  });
});
