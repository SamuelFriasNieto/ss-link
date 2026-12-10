// Protocolo de sala (ADR 0014): JSON sobre WebSocket entre la app y el servidor de salas. Lo comparten el cliente
// (este paquete) y el servidor (apps/rooms-server). Cambiar algo aquí es cambiar el protocolo: sube ROOM_PROTOCOL.
import { cleanName, parsePeerHello, parseRoomPeer, ROOM_LIMITS, type PeerHello, type RoomPeer } from '@ss-link/core';

/** Versión del protocolo que habla esta app. */
export const ROOM_PROTOCOL = 1;
/** La versión más antigua que acepta el servidor. */
export const MIN_ROOM_PROTOCOL = 1;

export const MAX_PEERS = 8;
/** Mensajes por segundo y conexión que retransmite el servidor; el resto se descarta. */
export const MESSAGES_PER_SECOND = 40;

/** Sin O, 0, I, 1 ni L, que se confunden al dictarlos o copiarlos a mano. 31 símbolos. */
export const ROOM_CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const ROOM_CODE_LENGTH = 6;

/** Por qué el servidor no deja entrar. Una app puede recibir motivos que aún no conoce: llegan como texto. */
export type RefuseReason = 'client-too-old' | 'server-too-old' | 'room-full' | 'bad-code' | 'bad-name' | 'bad-message';

/** De la app al servidor. `join` es siempre el primero. */
export type ClientMsg =
  | { t: 'join'; name: string; appVersion: string }
  | { t: 'game'; hello: PeerHello | null }
  | { t: 'send'; to: string; ch: string; msg: unknown }
  | { t: 'ping' };

/** Del servidor a la app. */
export type ServerMsg =
  | { t: 'welcome'; you: string; peers: RoomPeer[] }
  | { t: 'refused'; reason: string }
  | { t: 'peer-joined'; peer: RoomPeer }
  | { t: 'peer-updated'; peer: RoomPeer }
  | { t: 'peer-left'; id: string }
  | { t: 'msg'; from: string; ch: string; msg: unknown }
  | { t: 'pong' };

/** Un código nuevo, al azar y sin sesgo: se descartan los bytes que no caben en un múltiplo del alfabeto. */
export function newRoomCode(random: (n: number) => Uint8Array = (n) => crypto.getRandomValues(new Uint8Array(n))): string {
  const n = ROOM_CODE_ALPHABET.length;
  const limit = 256 - (256 % n);
  let code = '';
  while (code.length < ROOM_CODE_LENGTH) {
    for (const b of random(ROOM_CODE_LENGTH - code.length)) {
      if (b < limit && code.length < ROOM_CODE_LENGTH) code += ROOM_CODE_ALPHABET[b % n];
    }
  }
  return code;
}

/** Lo que escribe el jugador, en la forma del código: mayúsculas, sin espacios ni guiones. */
export const normalizeRoomCode = (input: string) => input.toUpperCase().replace(/[\s-]/g, '');

export const isRoomCode = (s: string) =>
  s.length === ROOM_CODE_LENGTH && Array.from(s).every((c) => ROOM_CODE_ALPHABET.includes(c));

/** Dirección de una sala: `<servidor>/rooms/<código>?v=<protocolo>`. */
export const roomUrl = (server: string, code: string) => `${server.replace(/\/+$/, '')}/rooms/${code}?v=${ROOM_PROTOCOL}`;

/** null si el servidor entiende esa versión del protocolo; si no, el motivo para rechazarla. */
export function versionVerdict(v: string | null): RefuseReason | null {
  const n = v !== null && /^\d+$/.test(v) ? Number(v) : NaN;
  if (!(n >= MIN_ROOM_PROTOCOL)) return 'client-too-old';
  if (n > ROOM_PROTOCOL) return 'server-too-old';
  return null;
}

export const byteLength = (text: string) => new TextEncoder().encode(text).length;

type Obj = Record<string, unknown>;
const isObj = (x: unknown): x is Obj => typeof x === 'object' && x !== null && !Array.isArray(x);
const isId = (x: unknown): x is string => typeof x === 'string' && x.length > 0 && x.length <= ROOM_LIMITS.idChars;

function json(text: string): Obj | null {
  try {
    const x: unknown = JSON.parse(text);
    return isObj(x) ? x : null;
  } catch {
    return null;
  }
}

/** Un mensaje de la app al servidor, con solo los campos conocidos, o null si no cuadra. */
export function parseClientMsg(text: string): ClientMsg | null {
  const x = json(text);
  if (!x) return null;
  switch (x.t) {
    case 'join': {
      const name = cleanName(x.name);
      return name !== null && isId(x.appVersion) ? { t: 'join', name, appVersion: x.appVersion } : null;
    }
    case 'game': {
      if (x.hello === null) return { t: 'game', hello: null };
      const hello = parsePeerHello(x.hello);
      return hello ? { t: 'game', hello } : null;
    }
    case 'send':
      return (x.to === '*' || isId(x.to)) && isId(x.ch) && 'msg' in x ? { t: 'send', to: x.to, ch: x.ch, msg: x.msg } : null;
    case 'ping':
      return { t: 'ping' };
    default:
      return null;
  }
}

/** Un mensaje del servidor a la app, con solo los campos conocidos, o null si no cuadra (un jugador mal formado lo invalida entero). */
export function parseServerMsg(text: string): ServerMsg | null {
  const x = json(text);
  if (!x) return null;
  switch (x.t) {
    case 'welcome': {
      if (!isId(x.you) || !Array.isArray(x.peers) || x.peers.length > MAX_PEERS) return null;
      const peers = x.peers.map(parseRoomPeer);
      return peers.every((p) => p !== null) ? { t: 'welcome', you: x.you, peers: peers as RoomPeer[] } : null;
    }
    case 'peer-joined':
    case 'peer-updated': {
      const peer = parseRoomPeer(x.peer);
      return peer ? { t: x.t, peer } : null;
    }
    case 'peer-left':
      return isId(x.id) ? { t: 'peer-left', id: x.id } : null;
    case 'msg':
      return isId(x.from) && isId(x.ch) && 'msg' in x ? { t: 'msg', from: x.from, ch: x.ch, msg: x.msg } : null;
    case 'refused':
      return isId(x.reason) ? { t: 'refused', reason: x.reason } : null;
    case 'pong':
      return { t: 'pong' };
    default:
      return null;
  }
}
