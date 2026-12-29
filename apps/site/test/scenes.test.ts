// De qué juego es lo que se ve en cada escena.
import { describe, expect, test } from 'vitest';
import { CHAPTERS, gameAt, SCENES } from '../src/live/scenes';

describe('el juego de cada escena', () => {
  test('la portada va alternando los dos, y cambia justo en el corte', () => {
    const { cuts, games } = SCENES.towns;
    expect(games).toHaveLength(cuts.length - 1);
    for (const [i, game] of games.entries()) {
      expect(gameAt(SCENES.towns, cuts[i])).toBe(game);
      expect(gameAt(SCENES.towns, cuts[i + 1] - 0.01)).toBe(game);
      expect(game).not.toBe(games[i + 1]);
    }
    expect(gameAt(SCENES.towns, cuts.at(-1)!)).toBe(games.at(-1)); // el último fotograma, antes de volver a empezar
  });

  test('un capítulo es entero del mismo, y entre los cuatro salen los dos', () => {
    for (const id of CHAPTERS) expect(gameAt(SCENES[id], 0)).toBe(gameAt(SCENES[id], 30));
    expect(new Set(CHAPTERS.map((id) => gameAt(SCENES[id], 0)))).toEqual(new Set(['SoulSilver', 'Platinum']));
  });
});
