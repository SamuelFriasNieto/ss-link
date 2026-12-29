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
  /** null: su equipo no está disponible, o va en `party5` o `party6`. */
  party: WirePartyMon[] | null;
  /**
   * Su equipo, si es de la 5.ª generación; entonces `party` es null. Va aparte porque una app anterior descarta el estado
   * entero si no entiende un Pokémon: así ve dónde está, y que su equipo no está disponible (ADR 0015).
   */
  party5?: WirePartyMon[];
  /** X e Y siguen la misma regla. Las apps anteriores ignoran este campo. */
  party6?: WirePartyMon[];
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

/** Un equipo que llega de otro jugador, todo de esa generación (sin decir nada, de la 4.ª), o null si algo no cuadra. */
function parseParty(x: unknown, generation?: 5 | 6): WirePartyMon[] | null {
  if (!Array.isArray(x) || x.length > WIRE_PARTY_MAX) return null;
  const party = x.map(parseWirePartyMon).filter((m) => m !== null && m.generation === generation);
  return party.length === x.length ? (party as WirePartyMon[]) : null;
}

/** El estado que manda otro jugador, con solo los campos conocidos, o null si algo no cuadra. */
export function parseFriendState(x: unknown): FriendState | null {
  if (!isObj(x) || x.v !== FRIEND_STATE_VERSION) return null;
  const position = x.position === null ? null : parseWirePosition(x.position);
  if (x.position !== null && position === null) return null;
  const place = parsePlace(x.place);
  const extra = place === null ? {} : { place };
  const party = x.party === null ? null : parseParty(x.party);
  if (x.party !== null && party === null) return null;
  if (x.party6 !== undefined) {
    if (party !== null || x.party5 !== undefined) return null;
    const party6 = parseParty(x.party6, 6);
    return party6 && { v: FRIEND_STATE_VERSION, position, party, party6, ...extra };
  }
  if (x.party5 === undefined) return { v: FRIEND_STATE_VERSION, position, party, ...extra };
  const party5 = parseParty(x.party5, 5);
  return party5 && { v: FRIEND_STATE_VERSION, position, party, party5, ...extra };
}
