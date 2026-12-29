import assert from 'node:assert/strict';
import { test } from 'node:test';
import { estimate, hold, phrases } from '../src/script.ts';

test('cada palabra va detrás de la anterior, a un ritmo que da tiempo a leer', () => {
  const words = estimate('Two friends. Two saves. One Pokémon world.');
  assert.deepEqual(words.map((w) => w.text), ['Two', 'friends.', 'Two', 'saves.', 'One', 'Pokémon', 'world.']);
  assert.equal(words[0]!.start, 0);
  words.forEach((w, i) => { assert.ok(w.end > w.start); if (i) assert.ok(w.start >= words[i - 1]!.end); });
  const rate = words.length / words.at(-1)!.end;
  assert.ok(rate > 1.6 && rate < 3.2, `${rate} palabras por segundo`);
});

test('tras un punto se para más que tras una coma, y tras una coma más que entre dos palabras', () => {
  const gap = (text: string) => { const [a, b] = estimate(text); return b!.start - a!.end; };
  assert.ok(gap('one. two') > gap('one, two'));
  assert.ok(gap('one, two') > gap('one two'));
});

test('el subtítulo se parte en cada signo de puntuación', () => {
  assert.deepEqual(phrases(estimate('With ss-link, you play. Jump in')).map((p) => p.map((w) => w.text).join(' ')), ['With ss-link,', 'you play.', 'Jump in']);
});

test('una pausa pedida retrasa lo que viene detrás', () => {
  const words = [{ text: 'Jump', start: 0, end: 0.3 }, { text: 'in.', start: 0.3, end: 0.6 }, { text: 'They', start: 1, end: 1.2 }, { text: 'win.', start: 1.2, end: 1.5 }];
  assert.deepEqual(hold(words, { in: 3 }).map((w) => w.start), [0, 0.3, 4, 4.2]);
  assert.deepEqual(hold(words, {}), words);
});

test('una pausa detrás de una palabra que no está en el guion es un error', () => {
  assert.throws(() => hold(estimate('Jump in.'), { out: 1 }), /out/);
});
