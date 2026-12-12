// Validación de lo que dicen de sí mismos los jugadores de una sala (ADR 0013). Lo escribe el cliente de otro
// jugador: nunca es de fiar. Lo usan el cliente de sala, el servidor y el adaptador del motor.
import type { PeerHello, RoomPeer } from './ports';

/** Límites de la sala. Son parte del protocolo de sala: cambiarlos es cambiar su versión (ADR 0014). */
export const ROOM_LIMITS = {
  /** Caracteres (puntos de código) de un nombre. */
  nameChars: 24,
  /** Caracteres de un id, una versión o un id de funcionalidad. */
  idChars: 40,
  labelChars: 80,
  features: 16,
  /** Bytes (UTF-8) de un mensaje entero de la app al servidor, con su sobre JSON. */
  messageBytes: 16 * 1024,
} as const;

type Obj = Record<string, unknown>;
const isObj = (x: unknown): x is Obj => typeof x === 'object' && x !== null && !Array.isArray(x);
const chars = (s: string) => Array.from(s).length;
/** Texto de entre `min` y `max` caracteres. Lo enorme se descarta antes de recorrerlo. */
const isText = (x: unknown, max: number, min = 0): x is string =>
  typeof x === 'string' && x.length <= max * 2 && chars(x) >= min && chars(x) <= max;
/** Controles, formato invisible (anchura cero, dirección del texto) y separadores de línea y párrafo. */
const HIDDEN = /[\p{Cc}\p{Cf}\u2028\u2029]/u;
const HIDDEN_ALL = new RegExp(HIDDEN.source, 'gu');
/**
 * Un id dentro de la sala, no el código de la sala: de jugador, de versión de la app, de sistema, familia, motor o versión
 * del juego, de funcionalidad o de canal. De 1 a 40 caracteres, sin caracteres ocultos.
 */
export const isRoomId = (x: unknown): x is string => isText(x, ROOM_LIMITS.idChars, 1) && !HIDDEN.test(x);
const isId = isRoomId;
const isIdOrNull = (x: unknown): x is string | null => x === null || isId(x);

/** El texto sin caracteres ocultos (los mismos que rechazan los analizadores de la sala). */
export const withoutHidden = (s: string) => s.replace(HIDDEN_ALL, '');

/** El nombre de un jugador sin espacios en los extremos, o null si está vacío, es largo o lleva caracteres ocultos. */
export function cleanName(x: unknown): string | null {
  if (typeof x !== 'string') return null;
  const name = x.trim();
  return name.length > 0 && isText(name, ROOM_LIMITS.nameChars) && !HIDDEN.test(name) ? name : null;
}

/** Un anuncio de juego con solo los campos conocidos, o null si algo no cuadra. */
export function parsePeerHello(x: unknown): PeerHello | null {
  if (!isObj(x)) return null;
  const { systemId, familyId, engineId, versionId, label, familyWire, features } = x;
  if (!isId(systemId) || !isIdOrNull(familyId) || !isIdOrNull(engineId) || !isIdOrNull(versionId)) return null;
  if (!isText(label, ROOM_LIMITS.labelChars) || HIDDEN.test(label)) return null;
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
