import { describe, expect, test } from 'vitest';
import { SoundQueue } from '../../src/renderer/sound-queue';

const RATE = 32728;
const TARGET = Math.round(RATE * 0.07);
const BLOCK = 128; // lo que piden los altavoces cada vez
const ms = (frames: number) => (frames / RATE) * 1000;

/**
 * `seconds` de sonido: el motor entrega un tono (a `pace` veces su ritmo) en tandas de `every` ms, y los altavoces
 * piden bloques seguidos. Devuelve lo que ha sonado y cuánto había en la cola en cada momento.
 */
function play(queue: SoundQueue, seconds: number, { pace = 1, every = (): number => 16.7, hz = 440 } = {}) {
  const heard: number[] = [];
  const held: number[] = [];
  let made = 0;
  let next = 0;
  let last = 0;
  for (let at = 0; at < seconds * RATE; at += BLOCK) {
    while (ms(at) >= next) {
      const frames = Math.round(((next - last) / 1000) * RATE * pace);
      const chunk = new Int16Array(frames * 2);
      for (let i = 0; i < frames; i++, made++) chunk[i * 2] = chunk[i * 2 + 1] = 10000 * Math.sin((2 * Math.PI * hz * made) / RATE);
      queue.push(chunk);
      last = next;
      next += every();
    }
    const [l, r] = [new Float32Array(BLOCK), new Float32Array(BLOCK)];
    queue.pull(l, r);
    heard.push(...l);
    held.push(queue.held);
  }
  return { heard, held, settled: held.slice(held.length >> 1) };
}

/** Muestras en silencio total después de haber empezado a sonar: huecos. */
function gaps(heard: number[]): number {
  const start = heard.findIndex((v) => v !== 0);
  let total = 0;
  let run = 0;
  for (const v of heard.slice(start)) {
    if (v === 0) run++;
    else {
      if (run > 8) total += run;
      run = 0;
    }
  }
  return total;
}
const average = (a: number[]) => a.reduce((s, v) => s + v, 0) / a.length;

describe('SoundQueue', () => {
  test('espera a tener la reserva antes de sonar, y después suena sin huecos con un retraso corto', () => {
    const q = new SoundQueue(TARGET);
    const { heard, settled } = play(q, 5);
    expect(heard.slice(0, 1000).every((v) => v === 0)).toBe(true);
    expect(gaps(heard)).toBe(0);
    expect(ms(average(settled))).toBeLessThan(90);
    expect(ms(average(settled))).toBeGreaterThan(40);
  });

  test.each([[0.985], [1.015]])('si el motor entrega a %s veces su ritmo, el retraso no crece ni se agota', (pace) => {
    const { heard, settled } = play(new SoundQueue(TARGET), 30, { pace });
    expect(gaps(heard)).toBe(0);
    expect(ms(Math.max(...settled))).toBeLessThan(140);
  });

  test('con entregas irregulares (de 5 a 35 ms) tampoco hay huecos', () => {
    let i = 0;
    const { heard } = play(new SoundQueue(TARGET), 10, { every: () => [5, 35, 10, 20, 8, 28][i++ % 6] });
    expect(gaps(heard)).toBe(0);
  });

  test('si de golpe llega mucho más de la cuenta, tira lo más antiguo en vez de arrastrar el retraso', () => {
    const q = new SoundQueue(TARGET);
    play(q, 2);
    q.push(new Int16Array(RATE)); // medio segundo de golpe
    expect(ms(q.held)).toBeLessThan(150);
  });

  test('si se agota, calla y vuelve a esperar la reserva: un hueco, no un chisporroteo', () => {
    const q = new SoundQueue(TARGET);
    q.push(new Int16Array(TARGET * 2).fill(1000));
    const [l, r] = [new Float32Array(TARGET * 2), new Float32Array(TARGET * 2)];
    q.pull(l, r);
    expect(l[0]).toBeCloseTo(1000 / 32768);
    expect(l.at(-1)).toBe(0);
    q.push(new Int16Array(200).fill(1000));
    const [l2, r2] = [new Float32Array(BLOCK), new Float32Array(BLOCK)];
    q.pull(l2, r2);
    expect(l2.every((v) => v === 0)).toBe(true);
  });

  test('corregir el ritmo apenas cambia el tono', () => {
    const { heard } = play(new SoundQueue(TARGET), 10, { pace: 1.01 });
    const tail = heard.slice(RATE * 5);
    let ups = 0;
    for (let i = 1; i < tail.length; i++) if (tail[i - 1] < 0 && tail[i] >= 0) ups++;
    const hz = ups / (tail.length / RATE);
    expect(Math.abs(hz / 440 - 1)).toBeLessThan(0.02);
  });

  test('cada canal va por su lado', () => {
    const q = new SoundQueue(4);
    q.push(Int16Array.of(1000, -2000, 1000, -2000, 1000, -2000, 1000, -2000, 1000, -2000));
    const [l, r] = [new Float32Array(2), new Float32Array(2)];
    q.pull(l, r);
    expect(l[0]).toBeCloseTo(1000 / 32768);
    expect(r[0]).toBeCloseTo(-2000 / 32768);
  });
});
