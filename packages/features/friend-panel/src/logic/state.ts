// Lo que el panel de amigos manda por la sala (su canal, ADR 0013): la posición y el resumen del equipo, en el formato
// común de la familia Pokémon (ADR 0015). Lo que llega de otro jugador se valida entero o se descarta entero.
import { parseWirePartyMon, parseWirePosition, WIRE_PARTY_MAX, type WirePartyMon, type WirePosition } from '@ss-link/family-pokemon';

/** Versión de los mensajes del panel de amigos. */
export const FRIEND_STATE_VERSION = 1;

export interface FriendState {
  v: typeof FRIEND_STATE_VERSION;
  /** null: su posición no está disponible. */
  position: WirePosition | null;
  /** null: su equipo no está disponible. */
  party: WirePartyMon[] | null;
}

type Obj = Record<string, unknown>;
const isObj = (x: unknown): x is Obj => typeof x === 'object' && x !== null && !Array.isArray(x);

/** El estado que manda otro jugador, con solo los campos conocidos, o null si algo no cuadra. */
export function parseFriendState(x: unknown): FriendState | null {
  if (!isObj(x) || x.v !== FRIEND_STATE_VERSION) return null;
  const position = x.position === null ? null : parseWirePosition(x.position);
  if (x.position !== null && position === null) return null;
  if (x.party === null) return { v: FRIEND_STATE_VERSION, position, party: null };
  if (!Array.isArray(x.party) || x.party.length > WIRE_PARTY_MAX) return null;
  const party = x.party.map(parseWirePartyMon);
  return party.every((m) => m !== null) ? { v: FRIEND_STATE_VERSION, position, party: party as WirePartyMon[] } : null;
}
