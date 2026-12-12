/** El cierre ordenado: el motor guarda la partida y para una sola vez, y hasta entonces la ventana no se cierra. */
export class Closing {
  private stopped = false;
  private pending: Promise<void> | null = null;

  constructor(private readonly stop: () => Promise<void>) {}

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
