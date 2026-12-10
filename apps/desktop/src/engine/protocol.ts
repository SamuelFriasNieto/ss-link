// Mensajes entre el proceso del motor y la ventana (ADR 0005).
import type { AvInfo, EngineMatch, FeatureStatus, InputState } from '@ss-link/core';

/** Órdenes que solo da el proceso principal (por `parentPort`): qué ROM se carga y cuándo se para. */
export type FromMain = { t: 'load'; romPath: string } | { t: 'stop' };

/** Lo que la ventana puede mandar al motor por su canal. Nunca decide qué ROM se carga ni cuándo se para. */
export type FromWindow =
  | { t: 'input'; state: InputState }
  /** La ventana ha pintado el último fotograma: el motor puede enviar otro. */
  | { t: 'frame-ack' }
  | { t: 'plugin'; id: string; msg: unknown };

export const WINDOW_ORDERS: ReadonlySet<string> = new Set<FromWindow['t']>(['input', 'frame-ack', 'plugin']);

export type ToEngine = FromMain | FromWindow;

export type FromEngine =
  | { t: 'av'; av: AvInfo }
  | { t: 'frame'; rgba: ArrayBuffer; width: number; height: number }
  | { t: 'audio'; samples: ArrayBuffer }
  | { t: 'session'; label: string; level: EngineMatch['level'] | null; gameCode: string; features: FeatureStatus[] }
  | { t: 'plugin'; id: string; msg: unknown }
  | { t: 'error'; message: string }
  | { t: 'stopped' };
