import type { Locale } from '@ss-link/core';
import { beforeEach, describe, expect, test } from 'vitest';
import { battleCode, deliver, isClean, leaveBattle, loadBattle, padding, shareOf } from '../test/fake-exp';
import { FakeMap } from '../test/fake-map';
import { texts } from '../texts';
import { loadVersions } from '../versions';
import { GameExp } from './exp';

const BADGES = 0x08c6_727c + 0x3418 + 0x0c;
let game: FakeMap;
const open = (locale: Locale = 'es') => new GameExp({ memory: game.memory, region: 'main', version: loadVersions()[0], texts: texts[locale] });
/** Un fotograma con esas opciones. */
const frame = (exp: GameExp, percent: number, offset: number | null) => [exp.share(percent), exp.apply(offset)];

beforeEach(() => {
  game = new FakeMap();
  game.put(BADGES, [0]);
});

describe('el reparto', () => {
  test('sin la opción, lo que diga el Repartir Exp. del juego, y no se toca nada', () => {
    loadBattle(game);
    const exp = open();
    for (let i = 0; i < 10; i++) expect(frame(exp, 0, null)[0]).toBe(true);
    expect(isClean(game)).toBe(true);
    expect(shareOf(game, 300, { item: true })).toEqual({ gains: 150, bench: true });
    expect(shareOf(game, 300)).toEqual({ gains: 0, bench: false });
  });

  test('con ella, los que no luchan cobran esa parte con el objeto encendido o apagado: nunca se suman', () => {
    loadBattle(game);
    frame(open(), 75, null);
    for (const item of [false, true]) expect(shareOf(game, 400, { item })).toEqual({ gains: 300, bench: true });
  });

  test('quien lucha cobra entero, y no pasa por ahí', () => {
    loadBattle(game);
    frame(open(), 50, null);
    // En el juego, quien ha luchado salta el punto: su experiencia ya está puesta.
    expect(shareOf(game, 301)).toEqual({ gains: 150, bench: true });
    expect(deliver(game, [{ gains: 301 }]).gains).toEqual([301]);
  });

  test('al 100 %, lo mismo que quien lucha, y siempre al menos un punto', () => {
    loadBattle(game);
    const exp = open();
    frame(exp, 100, null);
    expect(shareOf(game, 300).gains).toBe(300);
    frame(exp, 50, null);
    expect(shareOf(game, 1).gains).toBe(1);
  });

  test('puesto el código y apagada la opción, el juego hace lo suyo', () => {
    loadBattle(game);
    const exp = open();
    frame(exp, 100, null);
    frame(exp, 0, null);
    expect(isClean(game)).toBe(false);
    expect(shareOf(game, 300, { item: true })).toEqual({ gains: 150, bench: true });
    expect(shareOf(game, 300, { fought: 300 })).toEqual({ gains: 300, bench: false });
    expect(shareOf(game, 300)).toEqual({ gains: 0, bench: false });
  });
});

describe('el tope', () => {
  test('recorta a lo que falta sobre la suma de todos los rivales; quien ya está o lo pasa no gana nada', () => {
    loadBattle(game);
    expect(frame(open(), 0, -2)[1]).toEqual({ leader: 'Violeta', level: 12, limit: 10 });
    const { gains, asked } = deliver(game, [
      { gains: 500, level: 9, exp: 950 },
      { gains: 20, level: 9, exp: 950, form: 3 },
      { gains: 500, level: 10 },
      { gains: 500, level: 30, exp: 27000 },
      { level: 5, exp: 125 },
      { missing: true, gains: 9 },
    ]);
    expect(gains).toEqual([50, 20, 0, 0, 0, 9]);
    expect(asked).toEqual([
      [650, 0, 10],
      [651, 3, 10],
    ]);
  });

  test('sin tope no cambia nada, también con el reparto puesto', () => {
    loadBattle(game);
    frame(open(), 50, null);
    expect(deliver(game, [{ gains: 500 }, { gains: 9, level: 100 }])).toEqual({ gains: [500, 9], asked: [] });
  });

  test('sigue a las medallas, y con las ocho espera Dianta', () => {
    const exp = open();
    const cap = (bits: number) => {
      game.put(BADGES, [bits]);
      return exp.apply(0) as { leader: string; limit: number };
    };
    expect([0, 1, 3, 7, 15, 31, 63, 127, 255].map((bits) => cap(bits).limit)).toEqual([12, 25, 32, 34, 37, 42, 48, 59, 68]);
    expect(cap(255).leader).toBe('Dianta');
    expect(open('en').apply(0)).toMatchObject({ leader: 'Diantha' });
    expect(open('fr').apply(0)).toMatchObject({ leader: 'Dianthéa' });
  });

  test('sin partida no se aplica', () => {
    game.reset();
    expect(open().apply(0)).toMatchObject({ limit: null });
  });
});

describe('cuándo se toca el juego', () => {
  test('fuera del combate, nunca; en él, una vez; y otra vez cuando la pieza vuelve limpia', () => {
    const exp = open();
    for (let i = 0; i < 10; i++) expect(frame(exp, 50, 0)[0]).toBe(true);
    expect(game.codeWrites).toBe(0);
    for (const times of [1, 2]) {
      loadBattle(game);
      for (let i = 0; i < 10; i++) frame(exp, 50, 0);
      expect(game.codeWrites).toBe(times);
      expect(shareOf(game, 300).gains).toBe(150);
      leaveBattle(game);
      frame(exp, 50, 0);
    }
  });

  test('un estado guardado con las opciones puestas obedece a las de ahora, también recién abierta la app', () => {
    loadBattle(game);
    frame(open(), 100, 0);
    const exp = open();
    frame(exp, 0, null);
    expect(shareOf(game, 300).gains).toBe(0);
    expect(deliver(game, [{ gains: 9999 }]).gains).toEqual([9999]);
    frame(exp, 50, null);
    expect(shareOf(game, 300).gains).toBe(150);
  });

  test('si el código no es el que se conoce, o no hay sitio, lo dice y no toca nada', () => {
    const cases = [
      () => loadBattle(game, { code: battleCode((b) => b.fill(0, 0, 0x40)) }),
      () => loadBattle(game, { constants: padding + 0x20 }),
      () => (loadBattle(game), game.put(padding + 0x20, [1])),
    ];
    for (const prepare of cases) {
      game = new FakeMap();
      prepare();
      expect(frame(open(), 50, 0)).toEqual([expect.objectContaining({ unavailable: true }), expect.objectContaining({ unavailable: true })]);
      expect(game.codeWrites).toBe(0);
    }
  });

  test('en otro programa, como el de la actualización, no se puede', () => {
    game.otherProgram();
    loadBattle(game);
    expect(open().share(50)).toMatchObject({ unavailable: true, reason: texts.es.cannotRead });
    expect(isClean(game)).toBe(true);
  });
});
