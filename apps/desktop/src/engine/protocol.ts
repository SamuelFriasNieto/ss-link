// Mensajes entre el proceso del motor y la ventana (ADR 0005).
import type { NetSend, RoomToEngine } from '@ss-link/adapter-network-websocket';
import type { AvInfo, EngineMatch, FeatureStatus, InputState, PeerHello } from '@ss-link/core';

/** Órdenes que solo da el proceso principal (por `parentPort`): qué ROM se carga y cuándo se para. */
export type FromMain = { t: 'load'; romPath: string } | { t: 'stop' };

/** Lo que la ventana puede mandar al motor por su canal. Nunca decide qué ROM se carga ni cuándo se para. */
export type FromWindow =
  | { t: 'input'; state: InputState }
  /** La ventana ha pintado el último fotograma: el motor puede enviar otro. */
  | { t: 'frame-ack' }
  | { t: 'plugin'; id: string; msg: unknown }
  /** La sala que lleva la ventana (ADR 0013): quién hay y lo que llega. El motor lo vuelve a validar. */
  | RoomToEngine;

/** Las órdenes que el motor acepta por el canal de la ventana. El `Record` obliga a apuntar aquí cada orden nueva de `FromWindow`. */
const windowOrders: Record<FromWindow['t'], true> = { input: true, 'frame-ack': true, plugin: true, room: true, net: true };
export const WINDOW_ORDERS: ReadonlySet<string> = new Set(Object.keys(windowOrders));

export type ToEngine = FromMain | FromWindow;

export type FromEngine =
  | { t: 'av'; av: AvInfo }
  | { t: 'frame'; rgba: ArrayBuffer; width: number; height: number }
  | { t: 'audio'; samples: ArrayBuffer }
  /** `hello`: el anuncio de juego que la ventana manda a la sala. */
  | { t: 'session'; label: string; level: EngineMatch['level'] | null; gameCode: string; features: FeatureStatus[]; hello: PeerHello }
  | { t: 'plugin'; id: string; msg: unknown }
  | NetSend
  | { t: 'error'; message: string }
  | { t: 'stopped' };
