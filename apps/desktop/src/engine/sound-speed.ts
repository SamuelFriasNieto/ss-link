// El sonido cuando el juego no va a 1× (ADR 0021): a la ventana siempre le llega un flujo a ritmo normal.

/**
 * Trozo de sonido que se conserva entero, cuánto se funde con el siguiente y cuánto se busca el mejor empalme, en
 * segundos: la GBA da el doble de muestras que la DS. Con menos búsqueda, un tono grave no cabe entero y no encaja.
 */
const SEGMENT = 0.04;
const OVERLAP = 0.01;
const SEEK = 0.0125;
/** Al buscar el empalme se mira una muestra de cada tantas: las que caen en este tiempo. */
const PROBE = 1 / 16_000;

/** Cola de muestras estéreo intercaladas. */
class Fifo {
  private buf = new Int16Array(0);

  get frames(): number {
    return this.buf.length >> 1;
  }

  push(stereo: Int16Array): void {
    const next = new Int16Array(this.buf.length + stereo.length);
    next.set(this.buf);
    next.set(stereo, this.buf.length);
    this.buf = next;
  }

  drop(frames: number): void {
    this.buf = this.buf.slice(frames * 2);
  }

  slice(from: number, to: number): Int16Array {
    return this.buf.slice(from * 2, to * 2);
  }

  /** Las muestras tal cual, para leerlas sin copiar. */
  get raw(): Int16Array {
    return this.buf;
  }
}

/** Pasa un flujo frenado a su velocidad: cada muestra de salida es la media de las `speed` de entrada que le tocan. */
class Resampler {
  private readonly input = new Fifo();
  /** Dónde empieza la siguiente muestra de salida, en muestras de entrada. */
  private at = 0;

  process(stereo: Int16Array, speed: number): Int16Array {
    this.input.push(stereo);
    const src = this.input.raw;
    const available = this.input.frames;
    const out = new Int16Array((Math.ceil(available / speed) + 1) * 2);
    let n = 0;
    for (; this.at + Math.max(speed, 1) < available; this.at += speed, n++) {
      const from = this.at;
      const to = from + speed;
      const first = Math.floor(from);
      for (let c = 0; c < 2; c++) {
        if (speed < 1) {
          const t = from - first;
          out[n * 2 + c] = src[first * 2 + c] * (1 - t) + src[(first + 1) * 2 + c] * t;
          continue;
        }
        let sum = 0;
        for (let i = first; i < to; i++) sum += src[i * 2 + c] * (Math.min(i + 1, to) - Math.max(i, from));
        out[n * 2 + c] = sum / speed;
      }
    }
    const used = Math.floor(this.at);
    this.input.drop(used);
    this.at -= used;
    return out.slice(0, n * 2);
  }
}

/**
 * Comprime (o estira) el sonido en el tiempo sin cambiar el tono: toma trozos seguidos, se salta lo que sobra y los
 * empalma donde las ondas más se parecen, para que no se oiga la costura (WSOLA).
 */
class TimeStretch {
  private readonly input = new Fifo();
  // En muestras.
  private readonly segment: number;
  private readonly overlap: number;
  private readonly seek: number;
  private readonly step: number;
  private readonly probe: number;
  /** El final del último trozo, que se funde con el principio del siguiente. */
  private tail: Int16Array | null = null;
  /** Muestras que aún hay que saltarse, con su fracción. */
  private skip = 0;

  constructor(sampleRate: number) {
    this.segment = Math.round(SEGMENT * sampleRate);
    this.overlap = Math.round(OVERLAP * sampleRate);
    this.seek = Math.round(SEEK * sampleRate);
    this.step = this.segment - this.overlap;
    this.probe = Math.max(1, Math.round(PROBE * sampleRate));
  }

  process(stereo: Int16Array, speed: number): Int16Array {
    this.input.push(stereo);
    const parts: Int16Array[] = [];
    for (;;) {
      const jump = Math.min(Math.floor(this.skip), this.input.frames);
      this.input.drop(jump);
      this.skip -= jump;
      if (this.skip >= 1 || this.input.frames < this.seek + this.segment) break;
      const at = this.tail ? this.bestJoin(this.tail) : 0;
      const part = this.input.slice(at, at + this.step);
      if (this.tail) crossfade(this.tail, part, this.overlap);
      parts.push(part);
      this.tail = this.input.slice(at + this.step, at + this.segment);
      this.skip += this.step * speed;
    }
    const out = new Int16Array(parts.length * this.step * 2);
    parts.forEach((p, i) => out.set(p, i * this.step * 2));
    return out;
  }

  /** Dónde se parece más lo que viene al final del último trozo (correlación normalizada, con los dos canales juntos). */
  private bestJoin(tail: Int16Array): number {
    const src = this.input.raw;
    let best = 0;
    let bestScore = -Infinity;
    for (let at = 0; at < this.seek; at += this.probe) {
      let dot = 0;
      let energy = 1;
      for (let i = 0; i < this.overlap; i += this.probe) {
        const b = src[(at + i) * 2] + src[(at + i) * 2 + 1];
        dot += (tail[i * 2] + tail[i * 2 + 1]) * b;
        energy += b * b;
      }
      const score = dot / Math.sqrt(energy);
      if (score > bestScore) [best, bestScore] = [at, score];
    }
    return best;
  }
}

function crossfade(tail: Int16Array, part: Int16Array, overlap: number): void {
  for (let i = 0; i < overlap; i++) {
    const t = i / overlap;
    for (let c = 0; c < 2; c++) part[i * 2 + c] = tail[i * 2 + c] * (1 - t) + part[i * 2 + c] * t;
  }
}

/** Convierte lo que suena mientras el juego va a `speed`× en lo que se oye a 1×. Conserva estado entre trozos. */
export class SoundSpeed {
  private resampler: Resampler | null = null;
  private stretch: TimeStretch | null = null;

  constructor(private readonly sampleRate: number) {}

  /** `slowed`: la consola ya ha frenado el sonido por esa misma velocidad, así que basta con acelerarlo. */
  process(stereo: Int16Array, speed: number, slowed: boolean): Int16Array {
    if (speed === 1 || !slowed) this.resampler = null;
    if (speed === 1 || slowed) this.stretch = null;
    if (speed === 1) return stereo;
    return slowed ? (this.resampler ??= new Resampler()).process(stereo, speed) : (this.stretch ??= new TimeStretch(this.sampleRate)).process(stereo, speed);
  }
}
