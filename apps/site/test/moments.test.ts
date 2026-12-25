// Lo que pasa en cada capítulo, al ritmo de su clip.
import { describe, expect, test } from 'vitest';
import { ACCEPTED, Cues, CUES, DARK, dialogAt, noticeAt, type Stage } from '../src/live/moments';
import { SCENES, type Chapter } from '../src/live/scenes';

/** Pasa un clip entero a 30 fotogramas por segundo y apunta qué se ve y cuándo. */
function play(chapter: Chapter, seconds: number, from = 0) {
  const seen: string[] = [];
  let now = 0;
  const note = (what: string) => seen.push(`${now.toFixed(1)} ${what}`);
  const stage: Stage = {
    spark: (a, b, color) => note(`chispa ${a.side}→${b.side} ${color}`),
    burst: (at, color) => note(`estallido ${at.side} ${color}`),
    bubble: (side, emote) => note(`${side} ${emote}`),
    flash: (side) => note(`destello ${side}`),
  };
  const cues = new Cues(CUES[chapter]);
  for (let i = 0; i < seconds * 30; i++) {
    now = from + i / 30;
    for (const cue of cues.advance(now).due) cue(stage);
  }
  return seen;
}

describe('los momentos', () => {
  test('en el primero se cruzan dos chispas, cada uno aparece en el juego del otro y se saludan', () => {
    expect(play('map', 6)).toEqual([
      '1.9 chispa leo→ana gold',
      '2.0 chispa ana→leo silver',
      '2.3 estallido ana gold',
      '2.4 estallido leo silver',
      '3.1 ana smile',
      '3.9 leo heart',
    ]);
  });

  test('en el segundo, el reto cruza de Leo a Ana', () => {
    expect(play('challenge', 9)).toEqual(['4.0 chispa leo→ana gold']);
  });

  test('en el cuarto, la medalla salta de Ana a Leo', () => {
    expect(play('medal', 6)).toEqual(['1.5 chispa ana→leo gold', '2.1 destello leo', '2.1 estallido leo gold']);
  });

  test('si el clip salta más allá de un momento, ese ya no toca', () => {
    expect(play('map', 1, 4.1)).toEqual(['4.1 leo heart']);
  });
});

describe('Cues', () => {
  test('cada momento, una vez por vuelta del clip', () => {
    let times = 0;
    const cues = new Cues([[1, () => times++]]);
    const run = (now: number) => {
      const step = cues.advance(now);
      for (const cue of step.due) cue({} as Stage);
      return step.looped;
    };
    expect([0.9, 1, 1.1, 1.2].map(run)).toEqual([false, false, false, false]);
    expect(times).toBe(1);
    expect(run(0.05)).toBe(true); // el clip ha vuelto a empezar
    run(1.05);
    expect(times).toBe(2);
  });
});

describe('lo que la app enseña encima', () => {
  test('el aviso sale tras la chispa y, si nadie lo toca, «Unirme» se pulsa solo', () => {
    expect(dialogAt(4)).toBe('hidden');
    expect(dialogAt(5)).toBe('shown');
    expect(dialogAt(8.5)).toBe('pressed');
    expect(dialogAt(8.7)).toBe('hidden');
  });

  test('cuando alguien acepta, el clip sigue donde ya no hay aviso, y al combate se pasa después', () => {
    expect(dialogAt(ACCEPTED)).toBe('hidden');
    expect(DARK).toBeGreaterThan(ACCEPTED);
  });

  test('la notificación sale cuando llega la medalla', () => {
    expect([2, 3, 5.7, 5.9].map(noticeAt)).toEqual([false, true, true, false]);
  });

  test('las fotos son de un momento en que se ve lo que cuenta el capítulo', () => {
    expect(dialogAt(SCENES.challenge.still)).toBe('shown');
    expect(noticeAt(SCENES.medal.still)).toBe(true);
  });
});
