// El sonido, en su propio hilo (AudioWorklet): lo que haga la ventana no lo corta. Se compila aparte, como speakers.js.
import { SoundQueue } from './sound-queue';

// TypeScript no trae los tipos de este hilo.
declare class AudioWorkletProcessor {
  readonly port: MessagePort;
}
declare function registerProcessor(name: string, processor: new (options: { processorOptions: { target: number } }) => AudioWorkletProcessor): void;

registerProcessor(
  'speakers',
  class extends AudioWorkletProcessor {
    private readonly queue: SoundQueue;

    constructor({ processorOptions }: { processorOptions: { target: number } }) {
      super();
      this.queue = new SoundQueue(processorOptions.target);
      this.port.onmessage = (e: MessageEvent<Int16Array>) => this.queue.push(e.data);
    }

    process(_inputs: unknown, [[left, right]]: Float32Array[][]): boolean {
      this.queue.pull(left, right);
      return true;
    }
  },
);
