/** Cuánto se acelera o frena el sonido, como mucho, para volver a la reserva: un 1,5 % no se nota. */
const MAX_CORRECTION = 0.015;
/** A partir de cuántas reservas se tira lo más antiguo: es un atasco, y corregirlo poco a poco tardaría demasiado. */
const TOO_LATE = 2;
/** Cuánto pesa cada bloque en la media de lo que hay en la cola: la media tarda ~1 s en moverse, los vaivenes no cuentan. */
const WEIGHT = 0.004;

/**
 * La cola entre el motor y los altavoces. Lo que hay en ella es el retraso con el que se oye el juego, así que se
 * mantiene en una reserva fija: si sobra, el sonido va un pelo más rápido; si falta, un pelo más lento. Sin esto cada
 * tirón dejaba la cola un poco más llena y los efectos se acababan oyendo un cuarto de segundo tarde (ADR 0023).
 *
 * No usa nada del navegador: corre en el hilo del sonido (speakers.ts) y en los tests.
 */
export class SoundQueue {
  private readonly buf: Int16Array;
  private readonly capacity: number;
  private read = 0;
  private count = 0;
  /** Por dónde va entre dos muestras de la cola. */
  private part = 0;
  private average: number;
  /** Ya hay reserva para empezar a sonar. */
  private ready = false;

  /** `target`: la reserva, en muestras. */
  constructor(private readonly target: number) {
    this.capacity = Math.ceil(target * (TOO_LATE + 1)) + 2;
    this.buf = new Int16Array(this.capacity * 2);
    this.average = target;
  }

  /** Muestras en la cola. */
  get held(): number {
    return this.count;
  }

  /** `stereo`: muestras intercaladas L, R, L, R... */
  push(stereo: Int16Array): void {
    const frames = stereo.length >> 1;
    for (let f = Math.max(0, frames - this.capacity); f < frames; f++) {
      if (this.count === this.capacity) this.skip(1);
      const at = ((this.read + this.count) % this.capacity) * 2;
      this.buf[at] = stereo[f * 2];
      this.buf[at + 1] = stereo[f * 2 + 1];
      this.count++;
    }
    if (this.count > this.target * TOO_LATE) {
      this.skip(this.count - this.target);
      this.average = this.target;
    }
  }

  pull(left: Float32Array, right: Float32Array): void {
    if (!this.ready && this.count >= this.target) {
      this.ready = true;
      this.average = this.count;
    }
    this.average += (this.count - this.average) * WEIGHT;
    const off = Math.max(-1, Math.min(1, (this.average - this.target) / (this.target / 2)));
    const step = 1 + MAX_CORRECTION * off;
    for (let i = 0; i < left.length; i++) {
      if (this.ready && this.count < 2) this.ready = false;
      if (!this.ready) {
        left[i] = right[i] = 0;
        continue;
      }
      const a = this.read * 2;
      const b = ((this.read + 1) % this.capacity) * 2;
      left[i] = (this.buf[a] + (this.buf[b] - this.buf[a]) * this.part) / 32768;
      right[i] = (this.buf[a + 1] + (this.buf[b + 1] - this.buf[a + 1]) * this.part) / 32768;
      this.part += step;
      const whole = Math.floor(this.part);
      this.part -= whole;
      this.skip(Math.min(whole, this.count));
    }
  }

  private skip(frames: number): void {
    this.read = (this.read + frames) % this.capacity;
    this.count -= frames;
  }
}
