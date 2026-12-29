import type { Locale } from '@ss-link/core';
import { texts } from '../texts';

/** El cierre ordenado: el motor guarda la partida y para una sola vez, y hasta entonces la ventana no se cierra. */
export class Closing {
  private stopped = false;
  private pending: Promise<void> | null = null;

  private changing: Promise<void> | null = null;

  constructor(
    private readonly stop: (changing?: boolean) => Promise<void>,
    private readonly locale: () => Locale,
  ) {}

  changeGame(): Promise<void> {
    if (this.pending) return Promise.reject(Error(texts[this.locale()].library.closingWindow));
    this.changing ??= this.stop(true).finally(() => {
      this.changing = null;
    });
    return this.changing;
  }

  /** ¿Ya se puede cerrar la ventana? */
  get done(): boolean {
    return this.stopped;
  }

  shutdown(): Promise<void> {
    this.pending ??= this.stop()
      .catch((err) => console.error('El motor no paró bien al cerrar:', err))
      .then(() => void (this.stopped = true));
    return this.pending;
  }
}
