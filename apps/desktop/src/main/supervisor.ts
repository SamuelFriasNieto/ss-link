// Supervisa el proceso del motor (ADR 0005): uno por ROM, aviso si cae, parada ordenada al cerrar.

/** Lo que usamos de un `UtilityProcess` de Electron (inyectable para los tests). */
import type { SaveBinding } from '../engine/protocol';

export interface ChildLike {
  postMessage(message: unknown, transfer?: never[]): void;
  on(event: 'message', cb: (message: unknown) => void): void;
  on(event: 'exit', cb: (code: number) => void): void;
  kill(): void;
}

export type SupervisorEvent = { t: 'engine-crashed'; code: number };

const isStopped = (m: unknown) => typeof m === 'object' && m !== null && (m as { t?: unknown }).t === 'stopped';

export class EngineSupervisor {
  private child: ChildLike | null = null;
  /** Procesos que matamos nosotros: su salida no es una caída. */
  private readonly expected = new WeakSet<ChildLike>();

  constructor(
    private readonly spawn: () => ChildLike,
    private readonly onEvent: (e: SupervisorEvent) => void,
    /** Conecta el proceso nuevo con la ventana (canal de mensajes) antes de pedirle que cargue. */
    private readonly connect: (child: ChildLike) => void,
  ) {}

  /** ¿Hay un juego abierto? */
  get running(): boolean {
    return this.child !== null;
  }

  /** Cola de cargas: van de una en una y en orden. */
  private queue: Promise<void> = Promise.resolve();

  /**
   * Arranca un proceso nuevo para esta ROM. Si había otro, primero le pide que guarde la partida y pare
   * (como al cerrar la ventana), para no perder un guardado reciente.
   */
  load(romPath: string, stopTimeoutMs = 3000, binding?: SaveBinding): Promise<void> {
    const run = this.queue.then(async () => {
      await this.stop(stopTimeoutMs);
      const child = this.spawn();
      this.child = child;
      child.on('exit', (code: number) => {
        if (this.child === child) this.child = null;
        if (!this.expected.has(child)) this.onEvent({ t: 'engine-crashed', code });
      });
      this.connect(child);
      child.postMessage({ t: 'load', romPath, binding });
    });
    this.queue = run.catch(() => {});
    return run;
  }

  /** Pide al motor que guarde y pare; espera su "stopped" como mucho `timeoutMs` y luego lo mata. */
  async stop(timeoutMs = 3000): Promise<void> {
    const child = this.child;
    if (!child) return;
    this.expected.add(child);
    await new Promise<void>((resolve) => {
      const timer = setTimeout(resolve, timeoutMs);
      child.on('message', (m: unknown) => {
        if (isStopped(m)) {
          clearTimeout(timer);
          resolve();
        }
      });
      child.postMessage({ t: 'stop' });
    });
    this.kill();
  }

  private kill(): void {
    const child = this.child;
    if (!child) return;
    this.expected.add(child);
    this.child = null;
    child.kill();
  }
}
