import { expect, test } from 'vitest';
import { similarity } from './similarity';

const RATE = 32728;
/** Una melodía: cada nota dura `note` segundos. */
function tune(notes: number[], note: number): Float64Array {
  const per = Math.round(note * RATE);
  return Float64Array.from({ length: notes.length * per }, (_, i) => 8000 * Math.sin((2 * Math.PI * notes[Math.floor(i / per)] * i) / RATE));
}
const SONG = [440, 660, 550, 330, 880, 440, 590, 740, 500, 620, 350, 700, 470, 810, 390, 560];

test('una melodía se parece a sí misma, aunque la otra grabación empiece antes', () => {
  const reference = tune([300, 900, ...SONG, 450], 0.25);
  expect(similarity(reference, tune(SONG, 0.25), RATE)).toBeGreaterThan(0.95);
});

// Una consola no tarda siempre lo mismo en arrancar: la 3DS baila hasta un segundo.
test('también si es la referencia la que empieza un poco después', () => {
  const song = Array.from({ length: 80 }, (_, i) => SONG[(i * 7 + (i >> 4)) % SONG.length] + (i >> 4) * 13);
  expect(similarity(tune(song.slice(8), 0.25), tune(song.slice(0, 60), 0.25), RATE)).toBeGreaterThan(0.95);
});

test('se parece bastante menos a la misma más rápida, o más aguda', () => {
  const reference = tune([...SONG, ...SONG], 0.25);
  expect(similarity(reference, tune([...SONG, ...SONG, ...SONG], 0.1), RATE)).toBeLessThan(0.75);
  expect(
    similarity(
      reference,
      tune(
        SONG.map((hz) => hz * 2),
        0.25,
      ),
      RATE,
    ),
  ).toBeLessThan(0.75);
});

test('una grabación muda, o sin nada que cambie, no se parece a nada', () => {
  const reference = tune([...SONG, ...SONG], 0.25);
  expect(similarity(reference, new Float64Array(4 * RATE), RATE)).toBe(0);
  expect(similarity(new Float64Array(4 * RATE), reference, RATE)).toBe(0);
});
