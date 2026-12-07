import type { Disposable, UiBridge, UiChannel } from '@ss-link/core';

/** Lo mínimo de un MessagePort (de Electron, del navegador o de node:worker_threads). */
export interface PortLike {
  postMessage(message: unknown, transfer?: Transferable[]): void;
  on(cb: (message: unknown) => void): Disposable;
}

/** Mensaje de un plugin por el canal compartido. */
export interface PluginMessage {
  t: 'plugin';
  id: string;
  msg: unknown;
}

export const isPluginMessage = (m: unknown): m is PluginMessage =>
  typeof m === 'object' && m !== null && (m as PluginMessage).t === 'plugin' && typeof (m as PluginMessage).id === 'string';

/** Puerto UiBridge sobre un único MessagePort: cada plugin tiene su canal, identificado por su id. */
export function createUiBridge(port: PortLike): UiBridge {
  const listeners = new Map<string, Set<(msg: unknown) => void>>();
  port.on((m) => {
    if (!isPluginMessage(m)) return;
    for (const cb of listeners.get(m.id) ?? []) {
      try {
        cb(m.msg);
      } catch (err) {
        console.error(`Error en un oyente del canal "${m.id}":`, err); // un plugin roto no tumba a los demás
      }
    }
  });
  return {
    channel<M>(pluginId: string): UiChannel<M> {
      return {
        post: (msg: M) => port.postMessage({ t: 'plugin', id: pluginId, msg } satisfies PluginMessage),
        on: (cb: (msg: M) => void) => {
          const set = listeners.get(pluginId) ?? new Set();
          set.add(cb as (msg: unknown) => void);
          listeners.set(pluginId, set);
          return { dispose: () => set.delete(cb as (msg: unknown) => void) };
        },
      };
    },
  };
}
