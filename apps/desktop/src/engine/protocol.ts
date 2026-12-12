// Mensajes entre el proceso del motor y la ventana (ADR 0005).
import type { NetSend, RoomToEngine } from '@ss-link/adapter-network-websocket';
import type { AvInfo, EngineMatch, FeatureStatus, InputState, PeerHello, ScreenArea } from '@ss-link/core';

/** Órdenes que solo da el proceso principal (por `parentPort`): qué ROM se carga y cuándo se para. */
export type FromMain = { t: 'load'; romPath: string } | { t: 'stop' };

/** Las velocidades que se pueden elegir; el motor no acepta otras. */
export const SPEEDS: readonly number[] = [0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5];

/** Lo que la ventana puede mandar al motor por su canal. Nunca decide qué ROM se carga ni cuándo se para. */
export type FromWindow =
  | { t: 'input'; state: InputState }
  /** La pantalla se refresca: es lo que marca el ritmo del juego (ADR 0023). `at`: la hora del refresco, en el reloj de la ventana. */
  | { t: 'refresh'; at: number }
  /** La ventana ha pintado un fotograma: el motor puede enviar otro. */
  | { t: 'frame-ack' }
  /** Velocidad del juego y, con `normalSound`, si el sonido se queda a 1× aunque el juego vaya a otra. */
  | { t: 'playback'; speed: number; normalSound: boolean }
  | { t: 'plugin'; id: string; msg: unknown }
  /** La sala que lleva la ventana (ADR 0013): quién hay y lo que llega. El motor lo vuelve a validar. */
  | RoomToEngine;

/** Las órdenes que el motor acepta por el canal de la ventana. El `Record` obliga a apuntar aquí cada orden nueva de `FromWindow`. */
const windowOrders: Record<FromWindow['t'], true> = { input: true, refresh: true, 'frame-ack': true, playback: true, plugin: true, room: true, net: true };
export const WINDOW_ORDERS: ReadonlySet<string> = new Set(Object.keys(windowOrders));

export type ToEngine = FromMain | FromWindow;

export type FromEngine =
  | { t: 'av'; av: AvInfo }
  | { t: 'frame'; rgba: ArrayBuffer; width: number; height: number }
  | { t: 'audio'; samples: ArrayBuffer }
  /** Una vez por segundo: a qué velocidad va de verdad el juego (puede no llegar a la elegida). */
  | { t: 'speed'; real: number }
  /**
   * `hello`: el anuncio de juego que la ventana manda a la sala. `keepsSound`: con este juego, el sonido se puede quedar
   * a 1× a otras velocidades. `savedAt`: cuándo se guardó la partida por última vez, si hay.
   */
  | {
      t: 'session';
      label: string;
      level: EngineMatch['level'] | null;
      gameCode: string;
      features: FeatureStatus[];
      hello: PeerHello;
      keepsSound: boolean;
      screens: ScreenArea[];
      savedAt: number | null;
    }
  /** La partida se acaba de escribir en el disco. */
  | { t: 'saved'; at: number }
  | { t: 'plugin'; id: string; msg: unknown }
  | NetSend
  /** `saving`: no se ha podido guardar la partida. Se reintenta solo, y el siguiente `saved` dice que ya está. */
  | { t: 'error'; message: string; saving?: boolean }
  | { t: 'stopped' };
