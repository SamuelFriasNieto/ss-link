// Supervisa el proceso del motor (ADR 0005): uno por ROM, aviso si cae, parada ordenada al cerrar.

import type { Locale } from '@ss-link/core';
import type { SaveBinding } from '../engine/protocol';
import { texts } from '../texts';

/** Lo que usamos de un `UtilityProcess` de Electron (inyectable para los tests). */
export interface ChildLike {
  postMessage(message: unknown, transfer?: never[]): void;
  on(event: 'message', cb: (message: unknown) => void): void;
  on(event: 'exit', cb: (code: number) => void): void;
  kill(): void;
}

export type SupervisorEvent = { t: 'engine-crashed'; code: number };

const isStopped = (m: unknown) => typeof m === 'object' && m !== null && (m as { t?: unknown }).t === 'stopped';

export class EngineSupervisor {
  private closing = false;
  private stopping?: Promise<void>;
  private reply?: (reason?: string) => void;
  private child: ChildLike | null = null;
  /** Procesos que matamos nosotros: su salida no es una caída. */
  private readonly expected = new WeakSet<ChildLike>();

  constructor(
    private readonly spawn: () => ChildLike,
    private readonly onEvent: (e: SupervisorEvent) => void,
    /** Conecta el proceso nuevo con la ventana (canal de mensajes) antes de pedirle que cargue. */
    private readonly connect: (child: ChildLike) => void,
    private readonly locale: () => Locale,
  ) {}

  /** ¿Hay un juego abierto? */
  get running(): boolean {
    return this.child !== null;
  }

  /** Cola de cargas: van de una en una y en orden. */
  private queue: Promise<void> = Promise.resolve();

  /**
   * Arranca un proceso nuevo para esta ROM. Si había otro, primero le pide que guarde la partida y pare
   * sin forzar su salida. Si rechaza el cambio sigue en marcha.
   */
  load(romPath: string, binding?: SaveBinding): Promise<void> {
    const t = texts[this.locale()].library;
    const run = this.queue.then(async () => {
      if (this.stopping) throw Error(t.closingGame);
      await this.stop(undefined, true);
      if (this.closing) throw Error(t.closingApp);
      const child = this.spawn();
      this.child = child;
      child.on('message', (m) => {
        if (this.child !== child) return;
        if (isStopped(m)) this.reply?.();
        else if (m && typeof m === 'object' && 't' in m && m.t === 'blocked' && 'message' in m) this.reply?.(String(m.message));
      });
      child.on('exit', (code: number) => {
        if (this.child === child) this.reply?.(t.engineClosed);
        if (this.child === child) this.child = null;
        if (!this.expected.has(child)) this.onEvent({ t: 'engine-crashed', code });
      });
      this.connect(child);
      child.postMessage({ t: 'load', romPath, binding });
    });
    this.queue = run.catch(() => {});
    return run;
  }

  /** Si se cierra la ventana durante un cambio, se espera la misma escritura con el plazo de cierre. */
  async stop(timeoutMs = 3000, changing = false): Promise<void> {
    if (!changing) this.closing = true;
    const child = this.child;
    if (!child) return;
    if (!changing) this.expected.add(child);
    const timer = changing ? undefined : setTimeout(() => this.reply?.(), timeoutMs);
    try {
      if (this.stopping) {
        try {
          return await this.stopping;
        } catch (err) {
          // Un cambio rechazado conserva el motor. La X sí tiene que cerrarlo.
          if (changing || this.child !== child) throw err;
        }
      }
      this.stopping = new Promise<void>((resolve, reject) => {
        this.reply = (reason) => {
          if (reason && changing) reject(Error(reason));
          else resolve();
        };
        child.postMessage(changing ? { t: 'stop', changing } : { t: 'stop' });
      })
        .then(() => {
          if (this.child === child) this.kill();
        })
        .finally(() => {
          this.reply = undefined;
          this.stopping = undefined;
        });
      await this.stopping;
    } finally {
      clearTimeout(timer);
    }
  }

  private kill(): void {
    const child = this.child;
    if (!child) return;
    this.expected.add(child);
    this.child = null;
    child.kill();
  }
}
