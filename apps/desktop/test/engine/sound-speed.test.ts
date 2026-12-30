import { describe, expect, test } from 'vitest';
import { SoundSpeed } from '../../src/engine/sound-speed';

const RATE = 32728;
const CHUNK = 547; // lo que da el emulador por fotograma

/** Un tono: el izquierdo a `hz` y el derecho a la mitad. */
function tone(hz: number, seconds: number, rate = RATE): Int16Array {
  const frames = Math.round(seconds * rate);
  const out = new Int16Array(frames * 2);
  for (let i = 0; i < frames; i++) {
    out[i * 2] = 10000 * Math.sin((2 * Math.PI * hz * i) / rate);
    out[i * 2 + 1] = 10000 * Math.sin((2 * Math.PI * (hz / 2) * i) / rate);
  }
  return out;
}

function play(sound: SoundSpeed, input: Int16Array, speed: number, slowed: boolean): Int16Array {
  const parts: Int16Array[] = [];
  for (let i = 0; i < input.length; i += CHUNK * 2) parts.push(sound.process(input.subarray(i, i + CHUNK * 2), speed, slowed));
  const out = new Int16Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

const seconds = (s: Int16Array) => s.length / 2 / RATE;
/** Frecuencia de un canal, contando cuántas veces sube por cero. */
function pitch(s: Int16Array, channel: 0 | 1): number {
  let ups = 0;
  for (let i = 2 + channel; i < s.length; i += 2) if (s[i - 2] < 0 && s[i] >= 0) ups++;
  return ups / seconds(s);
}
/** El mayor salto entre dos muestras seguidas: un chasquido es un salto que el tono no explica. */
function worstJump(s: Int16Array): number {
  let worst = 0;
  for (let i = 2; i < s.length; i += 2) worst = Math.max(worst, Math.abs(s[i] - s[i - 2]));
  return worst;
}
const slope = (hz: number) => (10000 * 2 * Math.PI * hz) / RATE;

const SPEEDS = [0.5, 1.5, 2, 2.5, 3.3, 4, 5].map((s) => [s]);

describe('SoundSpeed: sonido que la consola ya ha frenado', () => {
  test.each(SPEEDS)('a %s× sale con su duración y su tono normales', (speed) => {
    // Frenado por `speed`: dura más y es más grave; hay que devolverlo a 600 Hz.
    const out = play(new SoundSpeed(RATE), tone(600 / speed, 2 * speed), speed, true);
    expect(seconds(out)).toBeCloseTo(2, 1);
    expect(pitch(out, 0) / 600).toBeCloseTo(1, 1);
    expect(pitch(out, 1) / 300).toBeCloseTo(1, 1);
    expect(worstJump(out)).toBeLessThan(slope(600) * 1.5);
  });

  test('da igual en qué trozos llegue', () => {
    const input = tone(150, 1);
    const whole = new SoundSpeed(RATE).process(input, 2.5, true);
    const parts = play(new SoundSpeed(RATE), input, 2.5, true);
    expect(parts).toEqual(whole);
  });
});

describe('SoundSpeed: sonido que va a la velocidad del juego', () => {
  test.each(SPEEDS)('a %s× dura lo que toca y conserva el tono, sin chasquidos', (speed) => {
    const out = play(new SoundSpeed(RATE), tone(600, 2 * speed), speed, false);
    expect(seconds(out)).toBeGreaterThan(1.85); // algo se queda dentro, a la espera de lo siguiente
    expect(seconds(out)).toBeLessThan(2.1);
    expect(pitch(out, 0) / 600).toBeCloseTo(1, 1);
    expect(pitch(out, 1) / 300).toBeCloseTo(1, 1);
    expect(worstJump(out)).toBeLessThan(slope(600) * 2);
  });
});

describe('SoundSpeed: la GBA, que da el doble de muestras por segundo', () => {
  const GBA_RATE = 65536;
  /** Lo que se aparta la señal de un tono puro de esa frecuencia: 0, nada. Un empalme que no encaja la estropea. */
  function impurity(s: Int16Array, hz: number, rate: number): number {
    const w = (2 * Math.PI * hz) / rate;
    let error = 0;
    let energy = 0;
    // En un tono puro, cada muestra sale de las que tiene a los lados, a un cuarto de vuelta.
    const quarter = Math.round(rate / hz / 4);
    for (let i = quarter; i < s.length / 2 - quarter; i++) {
      error += (s[(i - quarter) * 2] + s[(i + quarter) * 2] - 2 * Math.cos(w * quarter) * s[i * 2]) ** 2;
      energy += s[i * 2] ** 2;
    }
    return Math.sqrt(error / energy);
  }

  test.each([1.5, 2, 3.3, 4, 5])('a %s×, un tono grave sale tan limpio como en la DS', (speed) => {
    const [ds, gba] = [RATE, GBA_RATE].map((rate) => impurity(play(new SoundSpeed(rate), tone(100, 2 * speed, rate), speed, false), 100, rate));
    expect(gba).toBeLessThan(ds * 1.2 + 0.01);
  });
});

describe('SoundSpeed: a 1×', () => {
  test.each([[true], [false]])('el sonido sale tal cual (frenado: %s)', (slowed) => {
    const input = tone(440, 0.5);
    expect(play(new SoundSpeed(RATE), input, 1, slowed)).toEqual(input);
  });

  test('al volver a 1× no queda nada de antes', () => {
    const sound = new SoundSpeed(RATE);
    play(sound, tone(600, 1), 3, false);
    const input = tone(440, 0.2);
    expect(play(sound, input, 1, false)).toEqual(input);
  });
});

test('silencio entra, silencio sale', () => {
  for (const slowed of [true, false]) expect(play(new SoundSpeed(RATE), new Int16Array(RATE * 2), 3, slowed).every((v) => v === 0)).toBe(true);
});
