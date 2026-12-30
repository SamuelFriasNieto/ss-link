// Lo que dura como poco algo pulsado con el dedo o con el ratón.

/** Tres fotogramas de la consola. Un toque más corto que uno, el juego no lo vería: solo mira lo pulsado una vez por fotograma. */
export const MIN_PRESS_MS = 50;

/** Una cosa que se pulsa y se suelta. */
export class MinPress {
  private since = 0;
  private timer: ReturnType<typeof setTimeout> | undefined;

  down(): void {
    this.cancel();
    this.since = performance.now();
  }

  /** Llama a `release` ya, o cuando se cumpla el mínimo si no se vuelve a pulsar antes. */
  up(release: () => void): void {
    this.cancel();
    const left = this.since + MIN_PRESS_MS - performance.now();
    if (left <= 0) release();
    else this.timer = setTimeout(release, left);
  }

  cancel(): void {
    clearTimeout(this.timer);
  }
}
