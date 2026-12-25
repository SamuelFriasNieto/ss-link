// Lógica del proceso del motor, con sus dependencias inyectadas (entry.ts la conecta con Electron).
import { WINDOW_ORDERS, type FromEngine, type ToEngine } from './protocol';

/** Lo que usamos de un MessagePortMain de Electron. */
export interface PortMainLike {
  on(event: 'message', cb: (e: { data: unknown }) => void): void;
  start(): void;
  postMessage(message: unknown): void;
}

/** Lo que usamos de `process.parentPort` de un utilityProcess. */
export interface ParentLike {
  on(event: 'message', cb: (e: { data: unknown; ports: PortMainLike[] }) => void): void;
  postMessage(message: unknown): void;
}

export interface EngineConfig {
  dll: string;
  system: string;
  saves: string;
  storageRoot: string;
  /** Una de `RESOLUTIONS`: se fija al arrancar el proceso (ADR 0070). */
  resolution: number;
}

export interface HostLike {
  handle(m: ToEngine): Promise<void>;
  stop(changing?: boolean): Promise<void>;
}

const message = (err: unknown) => (err instanceof Error ? err.message : String(err)) || 'error sin mensaje';

/**
 * Recibe la configuración y el canal con la ventana por `parent`, crea el motor al primer `load` y le pasa
 * las órdenes. Cualquier error llega a la ventana como mensaje `error`: nunca se queda en negro sin explicación.
 * Cargar y parar solo los pide el proceso principal; por el canal de la ventana solo pasan sus propias órdenes.
 */
export function runEngineProcess(parent: ParentLike, createHost: (config: EngineConfig, post: (m: FromEngine) => void) => HostLike): void {
  let config: EngineConfig | null = null;
  let port: PortMainLike | null = null;
  let host: HostLike | null = null;

  const post = (m: FromEngine) => port?.postMessage(m);
  const fail = (err: unknown) => {
    console.error('Error en el motor:', err);
    post({ t: 'error', message: `Error en el motor: ${message(err)}` });
  };

  async function handle(m: ToEngine): Promise<void> {
    if (m.t === 'stop') {
      try {
        await host?.stop(m.changing);
      } catch (err) {
        if (m.changing) return parent.postMessage({ t: 'blocked', message: message(err) });
        fail(err);
      }
      parent.postMessage({ t: 'stopped' });
      return;
    }
    if (m.t === 'load' && !host) {
      if (!config || !port) throw new Error('El motor no tiene configuración o canal con la ventana');
      host = createHost(config, post);
    }
    await host?.handle(m);
  }

  const run = (m: ToEngine) => void handle(m).catch(fail);

  parent.on('message', (e) => {
    const m = e.data as { t: string };
    if (m.t === 'config') config = e.data as EngineConfig;
    else if (m.t === 'port') {
      port = e.ports[0];
      port.on('message', (ev) => {
        const t = (ev.data as { t?: unknown } | null)?.t;
        if (typeof t === 'string' && WINDOW_ORDERS.has(t)) run(ev.data as ToEngine);
        else post({ t: 'error', message: `Orden no permitida desde la ventana: ${String(t)}` });
      });
      port.start();
    } else run(m as ToEngine);
  });
}
