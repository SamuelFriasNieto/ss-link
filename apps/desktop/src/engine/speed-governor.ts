/** Parte del tiempo que se le deja libre al motor, para atender mensajes y absorber los tirones. */
const MARGIN = 0.9;
/** Cuánto pesa cada medida nueva: una mala suelta no debe notarse. */
const WEIGHT = 0.25;
/** Para volver a subir hace falta esta mejora: si no, el sonido cambiaría de ritmo a cada rato. */
const RAISE_STEP = 0.3;
const round = (speed: number) => Math.floor(speed * 10 + 1e-6) / 10;

/**
 * Decide a qué velocidad se mueve el juego: la elegida o, si el PC no llega, una algo menor que pueda mantener. Ir
 * estable importa más que ir al máximo: el sonido sigue a esta velocidad, y si bailara se oiría.
 */
export class SpeedGovernor {
  private chosen = 1;
  /** La velocidad que aguanta el PC, según lo medido; null si aún no se sabe. */
  private capacity: number | null = null;
  target = 1;

  choose(speed: number): void {
    this.chosen = speed;
    this.target = this.sustainable();
  }

  /** `frames` fotogramas han costado `busyMs` de trabajo. */
  measure(frames: number, busyMs: number, fps: number): void {
    if (frames === 0 || busyMs <= 0) return;
    const now = (frames * 1000) / busyMs / fps;
    this.capacity = this.capacity === null ? now : this.capacity + (now - this.capacity) * WEIGHT;
    const next = this.sustainable();
    const drops = next < this.target - 0.15;
    const recovers = next > this.target && (next === this.chosen || next >= this.target + RAISE_STEP);
    if (drops || recovers) this.target = next;
  }

  private sustainable(): number {
    if (this.chosen <= 1 || this.capacity === null) return this.chosen;
    return Math.min(this.chosen, Math.max(1, round(this.capacity * MARGIN)));
  }
}
