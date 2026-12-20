// Lo que el panel de amigos manda por la sala (su canal, ADR 0013): la posición y el resumen del equipo, en el formato
// común de la familia Pokémon (ADR 0015). Lo que llega de otro jugador se valida entero o se descarta entero.
import { withoutHidden } from '@ss-link/core';
import { parseWirePartyMon, parseWirePosition, WIRE_PARTY_MAX, type WirePartyMon, type WirePosition } from '@ss-link/family-pokemon';

/** Versión de los mensajes del panel de amigos. */
export const FRIEND_STATE_VERSION = 1;

export interface FriendState {
  v: typeof FRIEND_STATE_VERSION;
  /** null: su posición no está disponible. */
  position: WirePosition | null;
  /** null: su equipo no está disponible. */
  party: WirePartyMon[] | null;
  /**
   * El nombre del sitio donde está (#135), como lo escribe su ROM y en su idioma. Opcional: una app anterior no lo manda,
   * ni lo lee. Si no cuadra, se descarta solo él.
   */
  place?: string;
}

/** Más largo que cualquier nombre de sitio del juego. */
export const PLACE_MAX = 40;

/** El nombre de un sitio, sin espacios a los lados, o null si no es texto corto y visible. */
export function parsePlace(x: unknown): string | null {
  if (typeof x !== 'string' || x.length > PLACE_MAX * 2) return null;
  const place = x.trim();
  const chars = Array.from(place).length;
  return chars >= 1 && chars <= PLACE_MAX && withoutHidden(place) === place ? place : null;
}

type Obj = Record<string, unknown>;
const isObj = (x: unknown): x is Obj => typeof x === 'object' && x !== null && !Array.isArray(x);

/** El estado que manda otro jugador, con solo los campos conocidos, o null si algo no cuadra. */
export function parseFriendState(x: unknown): FriendState | null {
  if (!isObj(x) || x.v !== FRIEND_STATE_VERSION) return null;
  const position = x.position === null ? null : parseWirePosition(x.position);
  if (x.position !== null && position === null) return null;
  const place = parsePlace(x.place);
  const extra = place === null ? {} : { place };
  if (x.party === null) return { v: FRIEND_STATE_VERSION, position, party: null, ...extra };
  if (!Array.isArray(x.party) || x.party.length > WIRE_PARTY_MAX) return null;
  const party = x.party.map(parseWirePartyMon);
  return party.every((m) => m !== null) ? { v: FRIEND_STATE_VERSION, position, party: party as WirePartyMon[], ...extra } : null;
}
