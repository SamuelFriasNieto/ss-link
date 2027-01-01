// Mensajes entre el proceso del motor y la ventana (ADR 0005).
import type { NetSend, RoomToEngine } from '@ss-link/adapter-network-websocket';
import type { AvInfo, EngineMatch, FeatureStatus, InputState, Locale, PeerHello, ScreenArea } from '@ss-link/core';

/** Órdenes que solo da el proceso principal (por `parentPort`): qué ROM se carga y cuándo se para. */
export interface SaveBinding {
  save: string;
  sha1: string;
}
export type FromMain = { t: 'load'; romPath: string; binding?: SaveBinding } | { t: 'stop'; changing?: boolean };

/** Las velocidades que se pueden elegir; el motor no acepta otras. */
export const SPEEDS: readonly number[] = [0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5];

/** Cuántas veces la resolución de la consola se puede elegir para el dibujado (ADR 0070). */
export const RESOLUTIONS: readonly number[] = [1, 2, 3];

/** Huecos de estados de guardado (ADR 0025): del 1 al 4. */
export const STATE_SLOTS = 4;

/** Las franjas del día en las que se puede dejar el juego, con la hora a la que se queda en cada una (ADR 0026). */
export const DAY_TIMES = { morning: 8, day: 13, evening: 18, night: 22 } as const;
export type DayTime = keyof typeof DAY_TIMES;

/** Las proporciones de la panorámica (ADR 0064): ancho entre alto de la pantalla principal. */
export const WIDE_RATIOS = { '16:10': 16 / 10, '16:9': 16 / 9 } as const;
export type WideRatio = keyof typeof WIDE_RATIOS;

/** Los huecos de estados: cuándo se guardó cada uno (null: vacío), y si se puede deshacer la última carga. */
export interface StatesInfo {
  slots: (number | null)[];
  canUndo: boolean;
}

/** Lo que la ventana puede mandar al motor por su canal. Nunca decide qué ROM se carga ni cuándo se para. */
export type FromWindow =
  | { t: 'input'; state: InputState }
  /** La pantalla se refresca: es lo que marca el ritmo del juego (ADR 0023). `at`: la hora del refresco, en el reloj de la ventana. */
  | { t: 'refresh'; at: number }
  /** La ventana ha pintado un fotograma: el motor puede enviar otro. */
  | { t: 'frame-ack' }
  /** Velocidad del juego y, con `normalSound`, si el sonido se queda a 1× aunque el juego vaya a otra. */
  | { t: 'playback'; speed: number; normalSound: boolean }
  /** Estados de guardado (ADR 0025): guardar o cargar un hueco (1–4), o deshacer la última carga. */
  | { t: 'state'; action: 'save' | 'load'; slot: number }
  | { t: 'state'; action: 'undo' }
  /** Reparar la partida con la que el juego se ha atascado (ADR 0077). Se contesta con `repaired`; después hay que volver a abrir el juego. */
  | { t: 'repair' }
  /**
   * La partida guardada (ADR 0081): darla para exportarla, mirar si un archivo sirve para este juego, o cambiarla por el
   * último que se ha dado por bueno. Tras importar hay que volver a abrir el juego.
   */
  | { t: 'save-file'; action: 'export' | 'import' }
  | { t: 'save-file'; action: 'check'; data: Uint8Array }
  /** La hora del juego: fija en una franja del día, o null para seguir a la del PC (ADR 0026). */
  | { t: 'clock'; time: DayTime | null }
  /** Enseñar más mundo a los lados (ADR 0064), o null para la imagen de siempre. */
  | { t: 'wide'; ratio: WideRatio | null }
  /**
   * Solo en desarrollo (`tools/app`): juega esos fotogramas del juego con eso pulsado, suelta y contesta con `driven`. Se
   * cuentan aquí, así que da igual a qué velocidad vaya. Con 0 solo lee.
   */
  | { t: 'drive'; id: number; frames: number; state: InputState }
  | { t: 'plugin'; id: string; msg: unknown }
  /** La sala que lleva la ventana (ADR 0013): quién hay y lo que llega. El motor lo vuelve a validar. */
  | RoomToEngine;

/** Las órdenes que el motor acepta por el canal de la ventana. El `Record` obliga a apuntar aquí cada orden nueva de `FromWindow`. */
const windowOrders: Record<FromWindow['t'], true> = {
  input: true,
  refresh: true,
  'frame-ack': true,
  playback: true,
  state: true,
  repair: true,
  'save-file': true,
  clock: true,
  wide: true,
  drive: true,
  plugin: true,
  room: true,
  net: true,
};
export const WINDOW_ORDERS: ReadonlySet<string> = new Set(Object.keys(windowOrders));

export type ToEngine = FromMain | FromWindow;

export type FromEngine =
  | { t: 'av'; av: AvInfo }
  /** `wide`: la proporción con la que hay que enseñar la pantalla principal (ADR 0064); null, la suya. */
  | { t: 'frame'; rgba: ArrayBuffer; width: number; height: number; wide: number | null }
  /** La misma imagen otra vez: no lleva nada, pero ocupa su turno en la ventana y se confirma como las demás (ADR 0023). */
  | { t: 'frame-repeated' }
  | { t: 'audio'; samples: ArrayBuffer }
  /** Una vez por segundo: a qué velocidad va de verdad el juego (puede no llegar a la elegida). */
  | { t: 'speed'; real: number }
  /** La respuesta a `drive`: el fotograma del juego, la última velocidad medida y la elegida, y lo que lee el motor. */
  | { t: 'driven'; id: number; frame: number; speed: { real: number | null; chosen: number }; game: unknown }
  | { t: 'driven'; id: number; error: string }
  /**
   * `hello`: el anuncio de juego que la ventana manda a la sala. `keepsSound`: con este juego, el sonido se puede quedar
   * a 1× a otras velocidades. `savedAt`: cuándo se guardó la partida por última vez, si hay. `states`: los huecos de
   * estados de esta ROM. `canWiden`: el juego sabe enseñar más mundo a los lados (ADR 0064). `resolution`: la que se
   * pidió al abrir el juego y la que hay; si no coinciden, este equipo no puede (ADR 0070).
   * Null: con esta consola no se puede subir.
   */
  | {
      t: 'session';
      label: string;
      /** El juego reconocido, para que la ventana le ponga nombre en su idioma (ADR 0075). */
      gameId: string | null;
      /** El idioma en el que escribe este motor: el de cuando arrancó. */
      locale: Locale;
      level: EngineMatch['level'] | null;
      gameCode: string;
      features: FeatureStatus[];
      hello: PeerHello;
      keepsSound: boolean;
      screens: ScreenArea[];
      /** La consola tiene joystick (ADR 0076). */
      stick: boolean;
      /** La consola no tiene X ni Y. */
      withoutXY: boolean;
      /** Algunos juegos de la consola cuentan desde la hora que el jugador pone dentro de ellos (ADR 0026). */
      clockSetInGame: boolean;
      canWiden: boolean;
      resolution: { wanted: number; shown: number } | null;
      savedAt: number | null;
      states: StatesInfo;
    }
  /** La partida se acaba de escribir en el disco. */
  | { t: 'saved'; at: number }
  /** Los huecos de estados han cambiado: se ha guardado, cargado o deshecho. */
  | ({ t: 'states' } & StatesInfo)
  /** Cómo ha ido una orden de estados, con el aviso para el jugador. */
  | { t: 'state-done'; ok: boolean; text: string }
  /** El juego se ha atascado al cargar la partida y se puede reparar (ADR 0077): `about` lo cuenta. Null: ya no lo está. */
  | { t: 'stuck'; about: string | null }
  /** La partida reparada está en el disco, o por qué no. Tras un `ok`, este juego ya no avanza ni guarda. */
  | { t: 'repaired'; ok: true }
  | { t: 'repaired'; ok: false; text: string }
  /** La partida, para que la ventana la entregue donde diga el jugador. */
  | { t: 'save-exported'; data: Uint8Array }
  /** El archivo sirve. `known`: lo ha reconocido el motor; si no, solo se ha mirado el tamaño. */
  | { t: 'save-checked'; known: boolean }
  /** La partida importada está en el disco. Este juego ya no avanza ni guarda. */
  | { t: 'save-imported' }
  /** Por qué no se ha podido exportar, aceptar o importar. La partida está como estaba. */
  | { t: 'save-failed'; text: string }
  | { t: 'plugin'; id: string; msg: unknown }
  | NetSend
  /** `saving`: no se ha podido guardar la partida. Se reintenta solo, y el siguiente `saved` dice que ya está. */
  | { t: 'error'; message: string; saving?: boolean }
  | { t: 'stopped' };
