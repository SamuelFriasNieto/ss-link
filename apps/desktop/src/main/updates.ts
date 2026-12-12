// Actualizaciones de la app instalada (ADR 0016). Squirrel descarga la versión nueva en segundo plano y la deja lista
// al lado de la que está en uso: se usa al reiniciar o la próxima vez que se abre la app.

/** Lo que usamos del `autoUpdater` de Electron (inyectable para los tests). */
export interface UpdaterLike {
  setFeedURL(options: { url: string }): void;
  checkForUpdates(): void;
  quitAndInstall(): void;
  on(event: 'update-not-available', cb: () => void): unknown;
  on(event: 'error', cb: (err: Error) => void): unknown;
  /** Con Squirrel.Windows, `releaseName` es el número de la versión. */
  on(event: 'update-downloaded', cb: (event: unknown, releaseNotes: string, releaseName: string) => void): unknown;
}

/** Squirrel bloquea la app unos segundos tras instalarla: comprobar antes falla. */
const FIRST_CHECK_MS = 15_000;
const EVERY_MS = 3_600_000;

export interface RestartDeps {
  /** ¿Hay un juego abierto? */
  playing(): boolean;
  confirm(): Promise<boolean>;
  /** Guarda la partida y para el motor, como al cerrar la ventana. */
  shutdown(): Promise<void>;
}

export class Updates {
  private ready: string | null = null;
  private checking = false;
  private restarting = false;

  constructor(
    private readonly updater: UpdaterLike,
    private readonly options: { feedUrl: string; repoUrl: string; onReady(version: string): void },
  ) {
    updater.on('update-not-available', () => (this.checking = false));
    updater.on('error', (err) => this.failed(err));
    updater.on('update-downloaded', (_e, _notes, version) => {
      this.checking = false;
      this.ready = version;
      options.onReady(version);
    });
  }

  start(): void {
    try {
      this.updater.setFeedURL({ url: this.options.feedUrl });
    } catch (err) {
      this.failed(err as Error);
      return;
    }
    setTimeout(() => {
      this.check();
      setInterval(() => this.check(), EVERY_MS);
    }, FIRST_CHECK_MS);
  }

  private check(): void {
    if (this.checking || this.ready !== null) return; // cada comprobación descarga la versión otra vez
    this.checking = true;
    this.updater.checkForUpdates();
  }

  /** Actualizar nunca es imprescindible para jugar: los fallos van al registro y se reintenta en la siguiente. */
  private failed(err: Error): void {
    this.checking = false;
    console.warn('No se pudo comprobar si hay una versión nueva:', err.message);
  }

  /** La página con las novedades de la versión lista; null si no hay ninguna. */
  newsUrl(): string | null {
    if (this.ready === null) return null;
    const releases = `${this.options.repoUrl}/releases`;
    return /^\d+\.\d+\.\d+$/.test(this.ready) ? `${releases}/tag/v${this.ready}` : releases;
  }

  async restart(d: RestartDeps): Promise<void> {
    if (this.ready === null || this.restarting) return;
    this.restarting = true;
    try {
      if (d.playing() && !(await d.confirm())) return;
      await d.shutdown();
      this.updater.quitAndInstall();
    } finally {
      this.restarting = false;
    }
  }
}
