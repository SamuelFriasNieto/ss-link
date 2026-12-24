// Los bocadillos que se dibujan encima del juego, y el mosaico con el que cambia de escena.
import { describe, expect, test } from 'vitest';
import { bubbleSize, CROSSING, EMOTES, REPLIES } from '../src/live/overlay';
import { mosaicAt, transition } from '../src/live/mosaic';
import { SCENES } from '../src/live/scenes';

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
});

describe('el mosaico', () => {
  test('tapa cada corte del clip de la portada, y entre corte y corte no hay', () => {
    for (const cut of SCENES.towns.cuts!) {
      expect(mosaicAt(SCENES.towns, cut)).toBeCloseTo(14);
      expect(mosaicAt(SCENES.towns, cut + 0.17)).toBe(1);
    }
    expect(mosaicAt(SCENES.towns, 3)).toBe(1);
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
