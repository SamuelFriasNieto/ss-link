/** Por debajo de esta parte de la velocidad que se le pide, el juego no llega. Menos diferencia que esto es del reloj. */
const KEEPS_UP = 0.97;
/** Medidas seguidas sin llegar para bajar. Un tirón corto (cargar una zona, un combate que empieza) puede tocar dos. */
const BAD_TO_DROP = 3;
/** Medidas buenas antes de volver a subir. Se dobla cada vez que sube y no aguanta, para no estar cambiando. */
const HOLD = { min: 2, max: 32 };
/** Lo que baja como mucho de una vez: un bache fuerte dura poco, y muy abajo el PC rinde menos (ADR 0027). */
const MAX_DROP = 1;
/** Las velocidades van de medio en medio, como las que se pueden elegir. */
const halfBelow = (speed: number) => Math.floor(speed * 2) / 2;
/** Medidas buenas tras subir para dar la velocidad por buena. */
const PROVEN = 20;

/** Lo que ha hecho el motor en un rato: `busyMs` es lo que ha tardado en emular esos fotogramas. */
export interface Work {
  ms: number;
  frames: number;
  busyMs: number;
}

/**
 * Decide a qué velocidad se mueve el juego: la elegida mientras llegue. Solo baja cuando ya no está llegando, y entonces
 * a la mayor que pueda mantener, de medio en medio y sin caer más de 1× de una vez. Nunca más de lo necesario: cada imagen
 * cuesta lo mismo aunque el juego vaya más lento, así que al bajar el PC da menos de sí, y podría acabar en 1× pudiendo ir a 3×.
 *
 * No intenta adivinarlo antes (ADR 0027): lo que cuesta un fotograma cambia mucho de un momento a otro, y con el margen
 * que haría falta, un PC que llega a 4× se quedaría en 3×.
 */
export class SpeedGovernor {
  private chosen = 1;
  private bad = 0;
  /** La velocidad a la que ha ido en la mejor de esas medidas malas: las peores pueden ser de un tirón. */
  private bestBad = 0;
  private good = 0;
  private hold = HOLD.min;
  /** Ha subido hace poco, y aún no se sabe si aguanta. */
  private trying = false;
  target = 1;

  /** La elegida se prueba siempre: lo medido a otra velocidad engaña (a 1×, el procesador ahorra y tarda más). */
  choose(speed: number): void {
    this.chosen = speed;
    this.trying = false;
    this.hold = HOLD.min;
    this.move(speed);
  }

  measure({ ms, frames, busyMs }: Work, fps: number): void {
    if (this.chosen <= 1 || ms <= 0 || frames === 0 || busyMs <= 0) return; // a 1× o menos, el juego va como pueda
    const real = (frames * 1000) / ms / fps;
    if (real < this.target * KEEPS_UP) this.fallingShort(real);
    else this.keepingUp((frames * 1000) / busyMs / fps);
  }

  private fallingShort(real: number): void {
    this.good = 0;
    this.bestBad = Math.max(this.bestBad, real);
    if (++this.bad < BAD_TO_DROP || this.target <= 1) return;
    if (this.trying) this.hold = Math.min(this.hold * 2, HOLD.max);
    this.trying = false;
    this.move(Math.max(1, this.target - MAX_DROP, halfBelow(this.bestBad)));
  }

  /** `capacity`: la velocidad a la que iría sin descansar. */
  private keepingUp(capacity: number): void {
    this.bad = this.bestBad = 0;
    this.good++;
    if (this.trying && this.good >= PROVEN) [this.trying, this.hold] = [false, HOLD.min];
    if (this.target >= this.chosen || this.good < this.hold) return;
    const next = capacity >= this.chosen ? this.chosen : halfBelow(capacity);
    if (next <= this.target) return;
    this.trying = true;
    this.move(next);
  }

  private move(speed: number): void {
    this.target = speed;
    this.bad = this.bestBad = this.good = 0;
  }
}
