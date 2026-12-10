// Mensajes entre el proceso del motor y la ventana (ADR 0005).
import type { AvInfo, EngineMatch, FeatureStatus, InputState } from '@ss-link/core';

export type ToEngine =
  | { t: 'load'; romPath: string }
  | { t: 'input'; state: InputState }
  /** La ventana ha pintado el último fotograma: el motor puede enviar otro. */
  | { t: 'frame-ack' }
  | { t: 'plugin'; id: string; msg: unknown }
  | { t: 'stop' };

export type FromEngine =
  | { t: 'av'; av: AvInfo }
  | { t: 'frame'; rgba: ArrayBuffer; width: number; height: number }
  | { t: 'audio'; samples: ArrayBuffer }
  | { t: 'session'; label: string; level: EngineMatch['level'] | null; gameCode: string; features: FeatureStatus[] }
  | { t: 'plugin'; id: string; msg: unknown }
  | { t: 'error'; message: string }
  | { t: 'stopped' };
