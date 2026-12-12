import { AudioRing } from './audio-ring';

const RING_FRAMES = 16384;
const NODE_FRAMES = 2048;

/** Saca por los altavoces el audio que envía el motor, a su misma frecuencia de muestreo. */
export class Audio {
  private readonly ring = new AudioRing(RING_FRAMES);
  private ctx: AudioContext | null = null;
  private gain: GainNode | null = null;
  private level = 1;

  start(sampleRate: number): void {
    this.stop();
    this.ctx = new AudioContext({ sampleRate });
    const node = this.ctx.createScriptProcessor(NODE_FRAMES, 0, 2);
    node.onaudioprocess = (e) => this.ring.pull(e.outputBuffer.getChannelData(0), e.outputBuffer.getChannelData(1));
    this.gain = this.ctx.createGain();
    this.gain.gain.value = this.level;
    node.connect(this.gain);
    this.gain.connect(this.ctx.destination);
  }

  /** De 0 a 100. El oído no es lineal: al cuadrado, la mitad del recorrido suena a la mitad. */
  setVolume(percent: number): void {
    this.level = (percent / 100) ** 2;
    if (this.gain) this.gain.gain.value = this.level;
  }

  push(samples: Int16Array): void {
    if (this.ctx) this.ring.push(samples);
  }

  stop(): void {
    void this.ctx?.close();
    this.ctx = this.gain = null;
  }
}
