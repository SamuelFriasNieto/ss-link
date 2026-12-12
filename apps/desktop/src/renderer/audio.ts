/**
 * El sonido que se guarda antes de sonar: el retraso con el que se oye el juego. Con menos, un tirón corto del PC ya se
 * oye; con más, los pasos y los golpes llegan tarde.
 */
const RESERVE_MS = 70;

/** Saca por los altavoces el audio que envía el motor, a su misma frecuencia de muestreo. */
export class Audio {
  private ctx: AudioContext | null = null;
  private gain: GainNode | null = null;
  private speakers: AudioWorkletNode | null = null;
  private level = 1;

  start(sampleRate: number): void {
    this.stop();
    const ctx = (this.ctx = new AudioContext({ sampleRate }));
    const gain = (this.gain = ctx.createGain());
    gain.gain.value = this.level;
    gain.connect(ctx.destination);
    ctx.audioWorklet.addModule('speakers.js').then(
      () => {
        if (this.ctx !== ctx) return; // mientras cargaba se ha cambiado de juego
        const target = Math.round((sampleRate * RESERVE_MS) / 1000);
        this.speakers = new AudioWorkletNode(ctx, 'speakers', { numberOfInputs: 0, outputChannelCount: [2], processorOptions: { target } });
        this.speakers.connect(gain);
      },
      (err) => console.error('No se pudo iniciar el sonido:', err),
    );
  }

  /** De 0 a 100. El oído no es lineal: al cuadrado, la mitad del recorrido suena a la mitad. */
  setVolume(percent: number): void {
    this.level = (percent / 100) ** 2;
    if (this.gain) this.gain.gain.value = this.level;
  }

  /** Se queda con `samples`: pasan al hilo del sonido sin copiarse. */
  push(samples: Int16Array): void {
    this.speakers?.port.postMessage(samples, [samples.buffer]);
  }

  stop(): void {
    void this.ctx?.close();
    this.ctx = this.gain = this.speakers = null;
  }
}
