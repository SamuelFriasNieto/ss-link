// Los bocadillos que se dibujan encima del juego, y el mosaico con el que cambia de escena.
import { describe, expect, test } from 'vitest';
import { bubbleSize, CROSSING, drawBubble, EMOTES, REPLIES } from '../src/live/overlay';
import { mosaicAt, transition } from '../src/live/mosaic';
import { type Game, SCENES, type Side } from '../src/live/scenes';

describe('los emotes', () => {
  test('son los ocho de la app, en el orden de sus teclas', () => {
    expect(Object.keys(EMOTES)).toEqual(['exclamation', 'question', 'heart', 'smile', 'cross', 'check', 'dots', 'zzz']);
  });

  test('a cada uno se le contesta con otro que existe', () => {
    for (const reply of Object.values(REPLIES)) expect(EMOTES).toHaveProperty(reply);
    expect(Object.keys(REPLIES)).toEqual(Object.keys(EMOTES));
  });
});

describe('un bocadillo', () => {
  test('en la partida de quien lo manda sale al momento; en la otra, cuando la chispa ha cruzado', () => {
    expect(bubbleSize(200, true)).toBeCloseTo(1);
    expect(bubbleSize(200, false)).toBeNull();
    expect(bubbleSize(CROSSING + 200, false)).toBeCloseTo(1);
  });

  test('crece de golpe, pasándose un poco, y se encoge al irse', () => {
    expect(bubbleSize(0, true)).toBeCloseTo(0);
    expect(Math.max(...[80, 100, 120, 140].map((t) => bubbleSize(t, true)!))).toBeGreaterThan(1.05);
    expect(bubbleSize(1940, true)).toBeCloseTo(0.5);
    expect(bubbleSize(2001, true)).toBeNull();
  });

  test('sale encima de quien lo manda: en Platino, a un amigo que va dos casillas más abajo se le ve algo más lejos que en SoulSilver', () => {
    /** Dónde apoya, en píxeles de la consola, el bocadillo de `who` en la partida de `side`. */
    const foot = (game: Game, side: Side, who: Side) => {
      let at = [0, 0];
      const pen = new Proxy({} as Record<string, unknown>, {
        get: (_, name) => (name === 'translate' ? (x: number, y: number) => (at = [x, y]) : () => ({ width: 10 })),
        set: () => true,
      });
      drawBubble(pen as unknown as CanvasRenderingContext2D, 1, game, side, { side: who, emote: 'heart', at: 0 }, 1);
      return at;
    };
    for (const game of ['SoulSilver', 'Platinum'] as const) {
      const [own, friend] = [foot(game, 'leo', 'leo'), foot(game, 'leo', 'ana')];
      expect(own).toEqual([129, 75.5]); // cada uno va siempre en el centro de su pantalla
      expect(friend[0]).toBeGreaterThan(own[0]);
      expect(friend[1]).toBeGreaterThan(own[1] + 20);
      expect(foot(game, 'ana', 'leo')[1]).toBeLessThan(foot(game, 'ana', 'ana')[1] - 20);
    }
    expect(foot('Platinum', 'leo', 'ana')[1]).toBeGreaterThan(foot('SoulSilver', 'leo', 'ana')[1]);
    expect(foot('Platinum', 'ana', 'leo')[1]).toBeLessThan(foot('SoulSilver', 'ana', 'leo')[1]);
  });
});

describe('el mosaico', () => {
  test('tapa cada corte del clip de la portada, y entre corte y corte no hay', () => {
    for (const cut of SCENES.towns.cuts) {
      expect(mosaicAt(SCENES.towns, cut)).toBeCloseTo(14);
      expect(mosaicAt(SCENES.towns, cut + 0.17)).toBe(1);
    }
    expect(mosaicAt(SCENES.towns, 2.3)).toBe(1);
    expect(mosaicAt(SCENES.map, 0)).toBe(1); // los demás no cortan
  });

  test('al cambiar de capítulo se deshace la escena de antes y se rehace la nueva', () => {
    expect(transition(0)).toEqual({ old: true, block: 1 });
    expect(transition(229)).toMatchObject({ old: true });
    expect(transition(229)!.block).toBeGreaterThan(15);
    expect(transition(231)).toMatchObject({ old: false });
    expect(transition(231)!.block).toBeGreaterThan(15);
    expect(transition(460)).toBeNull();
  });
});
