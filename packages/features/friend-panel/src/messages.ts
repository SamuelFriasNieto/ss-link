import type { WirePartyMon } from '@ss-link/family-pokemon';

/** Un jugador de la sala, como lo muestra el panel. Todo lo que viene de él (nombre, juego, motes) va como texto. */
export interface FriendView {
  id: string;
  name: string;
  /** Lo que juega (el `label` de su anuncio), o null sin juego. */
  game: string | null;
  /** Su posición, solo si estáis en el mismo mundo; si no, el motivo. */
  position: { mapId: number; x: number; y: number } | { reason: string };
  /** Su equipo, o el motivo de no tenerlo. */
  party: WirePartyMon[] | { reason: string };
}

/** Lo que la lógica (motor) envía a la interfaz (ventana). */
export interface FriendPanelMsg {
  friends: FriendView[];
}

/**
 * Lo que la interfaz pide a la lógica. `ready`: se acaba de montar y quiere el estado actual (el primer mensaje de la
 * lógica sale antes de que la ventana monte el panel, y el canal no guarda nada para quien escucha tarde).
 */
export type FriendPanelRequest = { t: 'ready' };
