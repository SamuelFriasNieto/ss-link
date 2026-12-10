// Validación de lo que dicen de sí mismos los jugadores de una sala (ADR 0013). Lo escribe el cliente de otro
// jugador: nunca es de fiar. Lo usan el cliente de sala, el servidor y el adaptador del motor.
import type { PeerHello, RoomPeer } from './ports';

export const ROOM_LIMITS = {
  /** Caracteres (puntos de código) de un nombre. */
  nameChars: 24,
  /** Caracteres de un id, una versión o un id de funcionalidad. */
  idChars: 40,
  labelChars: 80,
  features: 16,
} as const;

type Obj = Record<string, unknown>;
const isObj = (x: unknown): x is Obj => typeof x === 'object' && x !== null && !Array.isArray(x);
const chars = (s: string) => Array.from(s).length;
const isText = (x: unknown, max: number, min = 0): x is string => typeof x === 'string' && chars(x) >= min && chars(x) <= max;
const isId = (x: unknown): x is string => isText(x, ROOM_LIMITS.idChars, 1);
const isIdOrNull = (x: unknown): x is string | null => x === null || isId(x);
// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u001f\u007f-\u009f]/;

/** El nombre de un jugador sin espacios en los extremos, o null si está vacío, es largo o lleva caracteres de control. */
export function cleanName(x: unknown): string | null {
  if (typeof x !== 'string') return null;
  const name = x.trim();
  return name.length > 0 && chars(name) <= ROOM_LIMITS.nameChars && !CONTROL.test(name) ? name : null;
}

/** Un anuncio de juego con solo los campos conocidos, o null si algo no cuadra. */
export function parsePeerHello(x: unknown): PeerHello | null {
  if (!isObj(x)) return null;
  const { systemId, familyId, engineId, versionId, label, familyWire, features } = x;
  if (!isId(systemId) || !isIdOrNull(familyId) || !isIdOrNull(engineId) || !isIdOrNull(versionId)) return null;
  if (!isText(label, ROOM_LIMITS.labelChars)) return null;
  if (familyWire !== null && !(Number.isInteger(familyWire) && (familyWire as number) >= 0)) return null;
  if (!Array.isArray(features) || features.length > ROOM_LIMITS.features || !features.every(isId)) return null;
  return { systemId, familyId, engineId, versionId, label, familyWire: familyWire as number | null, features: [...features] };
}

/** Un jugador de la sala con solo los campos conocidos, o null si algo no cuadra. */
export function parseRoomPeer(x: unknown): RoomPeer | null {
  if (!isObj(x)) return null;
  const { id, appVersion } = x;
  const name = cleanName(x.name);
  if (!isId(id) || name === null || name !== x.name || !isId(appVersion)) return null;
  if (x.game === null) return { id, name, appVersion, game: null };
  const game = parsePeerHello(x.game);
  return game ? { id, name, appVersion, game } : null;
}
