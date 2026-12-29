// Lógica del proceso del motor, con sus dependencias inyectadas (entry.ts la conecta con Electron).
import type { Locale } from '@ss-link/core';
import { DEFAULT_LOCALE } from '../locale';
import { texts } from '../texts';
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
  /** La carpeta de los núcleos: cuál toca depende de la ROM (ADR 0074). */
  cores: string;
  system: string;
  saves: string;
  storageRoot: string;
  /** Una de `RESOLUTIONS`: se fija al arrancar el proceso (ADR 0070). */
  resolution: number;
  /** El idioma de lo que lee el jugador: también se fija al arrancar (ADR 0075). */
  locale: Locale;
}

export interface HostLike {
  handle(m: ToEngine): Promise<void>;
  stop(changing?: boolean): Promise<void>;
}

/**
 * Recibe la configuración y el canal con la ventana por `parent`, crea el motor al primer `load` y le pasa
 * las órdenes. Cualquier error llega a la ventana como mensaje `error`: nunca se queda en negro sin explicación.
 * Cargar y parar solo los pide el proceso principal; por el canal de la ventana solo pasan sus propias órdenes.
 */
export function runEngineProcess(parent: ParentLike, createHost: (config: EngineConfig, post: (m: FromEngine) => void, romPath: string) => HostLike): void {
  let config: EngineConfig | null = null;
  let port: PortMainLike | null = null;
  let host: HostLike | null = null;

  /** Antes de la configuración no se sabe el idioma: vale el de fábrica. */
  const t = () => texts[config?.locale ?? DEFAULT_LOCALE].engine;
  const message = (err: unknown) => (err instanceof Error ? err.message : String(err)) || t().noMessage;
  const post = (m: FromEngine) => port?.postMessage(m);
  const fail = (err: unknown) => {
    console.error('Error en el motor:', err);
    post({ t: 'error', message: t().failed(message(err)) });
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
      if (!config || !port) throw new Error(t().notReady);
      host = createHost(config, post, m.romPath);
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
        const order = (ev.data as { t?: unknown } | null)?.t;
        if (typeof order === 'string' && WINDOW_ORDERS.has(order)) run(ev.data as ToEngine);
        else post({ t: 'error', message: t().forbidden(String(order)) });
      });
      port.start();
    } else run(m as ToEngine);
  });
}
