import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { Audio } from '../../src/renderer/audio';

/** Un AudioContext de mentira que apunta cómo se conectan las piezas. */
class FakeContext {
  static last: FakeContext;
  static load: () => Promise<void> = async () => {};
  destination = { name: 'altavoces' };
  modules: string[] = [];
  audioWorklet = { addModule: (url: string) => (this.modules.push(url), FakeContext.load()) };
  gain = { gain: { value: 1 }, to: null as unknown, connect: (to: unknown) => (this.gain.to = to) };
  constructor(readonly options: { sampleRate: number }) {
    FakeContext.last = this;
  }
  createGain = () => this.gain;
  close = async () => {};
}

class FakeNode {
  static made: FakeNode[] = [];
  to: unknown = null;
  got: Int16Array[] = [];
  transfers: unknown[][] = [];
  port = { postMessage: (m: Int16Array, transfer: unknown[] = []) => void (this.got.push(m), this.transfers.push(transfer)) };
  constructor(
    readonly ctx: unknown,
    readonly name: string,
    readonly options: { outputChannelCount: number[]; processorOptions: { target: number } },
  ) {
    FakeNode.made.push(this);
  }
  connect(to: unknown) {
    this.to = to;
  }
}

const loaded = () => new Promise((r) => setTimeout(r, 0));

beforeEach(() => {
  FakeNode.made = [];
  FakeContext.load = async () => {};
  vi.stubGlobal('AudioContext', FakeContext);
  vi.stubGlobal('AudioWorkletNode', FakeNode);
});
afterEach(() => void vi.unstubAllGlobals());

test('el sonido sale en estéreo, a la frecuencia del juego, y pasa por el volumen antes de los altavoces', async () => {
  new Audio().start(32728);
  await loaded();
  const { gain, destination, options, modules } = FakeContext.last;
  expect(modules).toEqual(['speakers.js']);
  expect(options.sampleRate).toBe(32728);
  const [node] = FakeNode.made;
  expect(node.options.outputChannelCount).toEqual([2]);
  expect(node.to).toBe(gain);
  expect(gain.to).toBe(destination);
});

test('lo que manda el motor llega al hilo del sonido', async () => {
  const audio = new Audio();
  audio.start(32728);
  await loaded();
  const samples = Int16Array.of(1, 2);
  audio.push(samples);
  expect(FakeNode.made[0].got).toEqual([samples]);
  expect(FakeNode.made[0].transfers).toEqual([[samples.buffer]]); // sin copiarlo: el motor ya no lo usa
});

test('lo que llega antes de estar listo se descarta: sería retraso', async () => {
  const audio = new Audio();
  audio.push(Int16Array.of(1, 2));
  audio.start(32728);
  audio.push(Int16Array.of(1, 2));
  await loaded();
  expect(FakeNode.made[0].got).toEqual([]);
});

test('si se cambia de juego mientras carga, el sonido del anterior no llega a conectarse', async () => {
  const audio = new Audio();
  audio.start(32728);
  audio.start(44100);
  await loaded();
  expect(FakeNode.made).toHaveLength(1);
  expect(FakeNode.made[0].ctx).toBe(FakeContext.last);
});

test('si el hilo del sonido no carga, se queda sin sonido pero el juego sigue', async () => {
  const error = vi.spyOn(console, 'error').mockImplementation(() => {});
  FakeContext.load = async () => {
    throw new Error('no carga');
  };
  const audio = new Audio();
  audio.start(32728);
  await loaded();
  expect(() => audio.push(Int16Array.of(1, 2))).not.toThrow();
  expect(error).toHaveBeenCalled();
  error.mockRestore();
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
