import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { Audio } from '../../src/renderer/audio';

/** Un AudioContext de mentira que apunta cómo se conectan las piezas. */
class FakeContext {
  static last: FakeContext;
  destination = { name: 'altavoces' };
  gain = { gain: { value: 1 }, to: null as unknown, connect: (to: unknown) => (this.gain.to = to) };
  source = { onaudioprocess: null, to: null as unknown, connect: (to: unknown) => (this.source.to = to) };
  constructor(readonly options: { sampleRate: number }) {
    FakeContext.last = this;
  }
  createScriptProcessor = () => this.source;
  createGain = () => this.gain;
  close = async () => {};
}

beforeEach(() => void vi.stubGlobal('AudioContext', FakeContext));
afterEach(() => void vi.unstubAllGlobals());

test('el sonido pasa por el volumen antes de llegar a los altavoces', () => {
  new Audio().start(32728);
  const { source, gain, destination, options } = FakeContext.last;
  expect(options.sampleRate).toBe(32728);
  expect(source.to).toBe(gain);
  expect(gain.to).toBe(destination);
});

test('el volumen elegido se aplica al momento y también al siguiente juego', () => {
  const audio = new Audio();
  audio.setVolume(0);
  audio.start(32728);
  expect(FakeContext.last.gain.gain.value).toBe(0);
  audio.setVolume(100);
  expect(FakeContext.last.gain.gain.value).toBe(1);
  audio.start(32728);
  expect(FakeContext.last.gain.gain.value).toBe(1);
});

test('a medio volumen suena a la mitad para el oído, no para la señal', () => {
  const audio = new Audio();
  audio.start(32728);
  audio.setVolume(50);
  expect(FakeContext.last.gain.gain.value).toBeCloseTo(0.25);
});
