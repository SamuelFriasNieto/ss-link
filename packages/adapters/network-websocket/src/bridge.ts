// El puerto NETWORK en el motor (ADR 0013): la sala la lleva la ventana, que le pasa al motor quién hay y lo que
// llega por un canal de mensajes. El motor no se fía de la ventana: vuelve a validar todo.
import { isRoomId, parseRoomPeer, type Disposable, type NetChannel, type Network, type RoomPeer } from '@ss-link/core';
import { MAX_PEERS } from './protocol';

/** Lo mínimo de un MessagePort (de Electron, del navegador o de node:worker_threads). */
export interface PortLike {
  postMessage(message: unknown): void;
  on(cb: (message: unknown) => void): Disposable;
}

/** De la ventana al motor: quién hay en la sala, y un mensaje que ha llegado por el canal de una funcionalidad. */
export type RoomToEngine = { t: 'room'; peers: RoomPeer[] } | { t: 'net'; from: string; ch: string; msg: unknown };

/** Del motor a la ventana: un mensaje para mandar por la sala. */
export interface NetSend {
  t: 'net-send';
  to: string;
  ch: string;
  msg: unknown;
}

type Obj = Record<string, unknown>;
const isObj = (x: unknown): x is Obj => typeof x === 'object' && x !== null && !Array.isArray(x);

/** Avisa a cada oyente; uno que falla no impide que lleguen los demás. */
function notify<A extends unknown[]>(listeners: Iterable<(...args: A) => void>, ...args: A): void {
  for (const cb of listeners) {
    try {
      cb(...args);
    } catch (err) {
      console.error('Error en un oyente de la sala:', err);
    }
  }
}

/** El puerto NETWORK sobre el canal con la ventana. */
export function createNetworkProxy(port: PortLike): Network {
  let peers: RoomPeer[] = [];
  const peerListeners = new Set<(p: RoomPeer[]) => void>();
  const channels = new Map<string, Set<(from: string, msg: unknown) => void>>();

  port.on((m) => {
    if (!isObj(m)) return;
    if (m.t === 'room') {
      const list = Array.isArray(m.peers) ? m.peers.slice(0, MAX_PEERS).map(parseRoomPeer) : [];
      peers = list.filter((p): p is RoomPeer => p !== null);
      notify(peerListeners, peers);
    } else if (m.t === 'net') {
      if (!isRoomId(m.from) || !isRoomId(m.ch) || !peers.some((p) => p.id === m.from)) return;
      notify(channels.get(m.ch) ?? [], m.from, m.msg);
    }
  });

  return {
    peers: () => peers,
    onPeers(cb) {
      peerListeners.add(cb);
      return { dispose: () => peerListeners.delete(cb) };
    },
    channel(featureId): NetChannel {
      return {
        send: (to, msg) => {
          try {
            port.postMessage({ t: 'net-send', to, ch: featureId, msg } satisfies NetSend);
          } catch {
            // no se puede copiar a la ventana (funciones, símbolos…): se descarta sin error, como dice el contrato
          }
        },
        on(cb) {
          const set = channels.get(featureId) ?? new Set();
          set.add(cb);
          channels.set(featureId, set);
          return { dispose: () => set.delete(cb) };
        },
      };
    },
  };
}
