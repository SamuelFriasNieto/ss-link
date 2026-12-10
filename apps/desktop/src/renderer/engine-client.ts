import { createUiBridge } from '@ss-link/adapter-ui-bridge-electron';
import type { Disposable, UiChannel } from '@ss-link/core';
import type { FromEngine, FromWindow } from '../engine/protocol';

type Of<T extends FromEngine['t']> = Extract<FromEngine, { t: T }>;

/** La ventana habla con el proceso del motor por un MessagePort. */
export class EngineClient {
  private readonly handlers = new Map<string, Set<(m: FromEngine) => void>>();
  private readonly bridge;

  constructor(private readonly port: MessagePort) {
    const listeners = new Set<(m: unknown) => void>();
    port.addEventListener('message', (e: MessageEvent) => {
      const m = e.data as FromEngine;
      for (const cb of this.handlers.get(m?.t) ?? []) cb(m);
      for (const cb of listeners) cb(m);
    });
    port.start();
    this.bridge = createUiBridge({
      postMessage: (m) => port.postMessage(m),
      on: (cb) => {
        listeners.add(cb);
        return { dispose: () => listeners.delete(cb) };
      },
    });
  }

  /** Solo las órdenes de la ventana: cargar y parar los pide el proceso principal. */
  send(m: FromWindow): void {
    this.port.postMessage(m);
  }

  on<T extends FromEngine['t']>(t: T, cb: (m: Of<T>) => void): Disposable {
    const set = this.handlers.get(t) ?? new Set();
    set.add(cb as (m: FromEngine) => void);
    this.handlers.set(t, set);
    return { dispose: () => set.delete(cb as (m: FromEngine) => void) };
  }

  /** Canal de un plugin con su lógica en el motor. */
  channel<M>(pluginId: string): UiChannel<M> {
    return this.bridge.channel<M>(pluginId);
  }
}
