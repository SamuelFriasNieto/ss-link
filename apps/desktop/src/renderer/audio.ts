import { AudioRing } from './audio-ring';

const RING_FRAMES = 16384;
const NODE_FRAMES = 2048;

/** Saca por los altavoces el audio que envía el motor, a su misma frecuencia de muestreo. */
export class Audio {
  private readonly ring = new AudioRing(RING_FRAMES);
  private ctx: AudioContext | null = null;

  start(sampleRate: number): void {
    this.stop();
    this.ctx = new AudioContext({ sampleRate });
    const node = this.ctx.createScriptProcessor(NODE_FRAMES, 0, 2);
    node.onaudioprocess = (e) => this.ring.pull(e.outputBuffer.getChannelData(0), e.outputBuffer.getChannelData(1));
    node.connect(this.ctx.destination);
  }

  push(samples: Int16Array): void {
    if (this.ctx) this.ring.push(samples);
  }

  stop(): void {
    void this.ctx?.close();
    this.ctx = null;
  }
}
