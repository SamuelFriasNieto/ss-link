/** Búfer circular de audio estéreo. Si se llena, descarta lo más antiguo; si se vacía, da silencio. */
export class AudioRing {
  private readonly buf: Int16Array;
  private read = 0;
  private count = 0;

  constructor(private readonly capacityFrames: number) {
    this.buf = new Int16Array(capacityFrames * 2);
  }

  get size(): number {
    return this.count;
  }

  /** `stereo`: muestras intercaladas L, R, L, R... */
  push(stereo: Int16Array): void {
    const frames = stereo.length >> 1;
    for (let f = 0; f < frames; f++) {
      if (this.count === this.capacityFrames) {
        this.read = (this.read + 1) % this.capacityFrames;
        this.count--;
      }
      const w = ((this.read + this.count) % this.capacityFrames) * 2;
      this.buf[w] = stereo[f * 2];
      this.buf[w + 1] = stereo[f * 2 + 1];
      this.count++;
    }
  }

  pull(left: Float32Array, right: Float32Array): void {
    for (let i = 0; i < left.length; i++) {
      if (this.count === 0) {
        left[i] = 0;
        right[i] = 0;
        continue;
      }
      left[i] = this.buf[this.read * 2] / 32768;
      right[i] = this.buf[this.read * 2 + 1] / 32768;
      this.read = (this.read + 1) % this.capacityFrames;
      this.count--;
    }
  }
}
