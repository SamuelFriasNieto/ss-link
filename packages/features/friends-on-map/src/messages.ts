/** Los emotes, en el orden de sus teclas (1 a 8) y de las direcciones del stick derecho, empezando por arriba (ADR 0048). */
export const EMOTES = ['exclamation', 'question', 'heart', 'smile', 'cross', 'check', 'dots', 'zzz'] as const;
export type Emote = (typeof EMOTES)[number];

/** Dónde está un amigo respecto a ti, para su etiqueta y su flecha. */
export type Whereabouts =
  /** En tu mapa, o en exteriores, donde las casillas siguen de una zona a otra: a cuántas casillas y hacia dónde. */
  | { kind: 'near'; tiles: number; dx: number; dy: number }
  /** En otro mapa del mismo juego. */
  | { kind: 'map' }
  /** Con otro juego: su nombre, tal como lo anuncia. */
  | { kind: 'game'; game: string }
  /** No se sabe (aún no ha mandado dónde está, o no tiene esta funcionalidad). */
  | { kind: 'unknown' };

export interface MapFriend {
  /** El id de jugador de la sala. */
  id: string;
  /** Lo escribe él: siempre como texto. */
  name: string;
  where: Whereabouts;
}

/** Un punto de una pantalla de la consola, en sus píxeles (`ScreenSpot`). Puede caer fuera de ella. */
export interface Spot {
  screen: number;
  x: number;
  y: number;
}

/** Lo que la lógica (motor) envía a la interfaz (ventana). */
export interface FriendsOnMapMsg {
  /** Los demás jugadores de la sala, en el orden en que llegaron. */
  friends: MapFriend[];
  /**
   * Encima de tu cabeza y de la de cada amigo que se ve en tu mapa (por id). Null si este juego no dice dónde sale cada uno
   * (sin `ON_SCREEN`): entonces no hay emotes ni flechas.
   */
  spots: { self: Spot | null; friends: Record<string, Spot> } | null;
  /** Los emotes que duran aún: el tuyo y los de los amigos (por id). */
  emotes: { self: Emote | null; friends: Record<string, Emote> };
  /** Por qué en este juego no se puede ver a los demás, o null si se puede. Va al aviso de arriba de la columna. */
  reason: string | null;
}

/**
 * Lo que la interfaz pide a la lógica. `ready`: acaba de montarse y quiere el estado actual. `emote`: el número de una
 * tecla (1 a 8), que la app manda al pulsarla o al empujar el stick derecho.
 */
export type FriendsOnMapRequest = { ready: true } | { emote: number };
