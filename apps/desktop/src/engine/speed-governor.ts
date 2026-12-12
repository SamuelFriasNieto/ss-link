/** Parte del tiempo que se le deja libre al motor, para atender mensajes y absorber los tirones. */
const MARGIN = 0.9;
/** Cuánto pesa cada medida nueva: una mala suelta no debe notarse. */
const WEIGHT = 0.25;
/** Para bajar tiene que faltar un poco, y para subir sobrar: justo en el límite, cambiaría a cada rato. */
const DROP_BELOW = 0.97;
const RAISE_ABOVE = 1.08;

/**
 * Decide a qué velocidad se mueve el juego: la elegida o, si el PC no llega, la mayor entera que pueda mantener. Entera
 * para que cada refresco de la pantalla avance lo mismo: a 3,3× unos avanzarían 3 fotogramas y otros 4, y se vería a
 * tirones. Ir estable importa más que ir al máximo; el sonido también sigue a esta velocidad.
 */
export class SpeedGovernor {
  private chosen = 1;
  /** La velocidad que aguanta el PC, según lo medido; null si aún no se sabe. */
  private capacity: number | null = null;
  target = 1;

  choose(speed: number): void {
    this.chosen = speed;
    this.target = speed <= this.sustainable() ? speed : this.wholeBelow();
  }

  /** `frames` fotogramas han costado `busyMs` de trabajo. */
  measure(frames: number, busyMs: number, fps: number): void {
    if (frames === 0 || busyMs <= 0) return;
    const now = (frames * 1000) / busyMs / fps;
    this.capacity = this.capacity === null ? now : this.capacity + (now - this.capacity) * WEIGHT;
    if (this.chosen <= 1) return;
    const next = Math.min(this.chosen, Math.floor(this.target) + 1);
    if (this.sustainable() < this.target * DROP_BELOW) this.target = this.wholeBelow();
    else if (next > this.target && this.sustainable() >= next * RAISE_ABOVE) this.target = next;
  }

  /** Lo que aguanta el PC con margen; a 1× o menos no se limita: el juego va como pueda. */
  private sustainable(): number {
    return this.chosen <= 1 || this.capacity === null ? Infinity : this.capacity * MARGIN;
  }

  private wholeBelow(): number {
    return Math.max(1, Math.floor(this.sustainable()));
  }
}
