// Las colas de paquetes entre el juego y la app (ADR 0038): leer lo que el juego manda, y prepararle lo que llega.
import { decodePartyPk4 } from '@ss-link/family-pokemon';
import { IN_ROOM, PARTY } from './program';

/** Un paquete del combate, tal como lo hace el juego: quién lo manda (0, el retado; 1, el compañero), su tipo y sus datos. */
export interface GamePacket {
  from: number;
  type: number;
  data: Uint8Array;
}

/** Los tipos que pasan por un combate en pareja: ponerse de acuerdo en dónde va cada uno, y el propio combate. */
export const PACKET = {
  /** He llegado a tal punto; todos han llegado; y ha llegado tal jugador. */
  arrived: 16,
  all: 17,
  one: 18,
  /** El combate se ha acabado: lo dice el retado. */
  close: 22,
  /** Las órdenes de cada turno y sus respuestas. */
  action: 23,
  /** Lo que cada uno dice de sí mismo al empezar (su ficha, su equipo…); y entre medias, los rivales, que los manda el retado. */
  firstOwn: 24,
  /** El primero de esos: la versión del combate de su juego, que solo sirve para elegir quién lo lleva (`takeIn`). */
  version: 24,
  firstFoes: 29,
  /** De ellos, los dos equipos: el del primer lado y el del segundo. */
  foesParty: 31,
  othersParty: 32,
  lastOwn: 33,
  /**
   * Tipos reservados a ss-link (ADR 0050): van con los del juego, en el mismo orden, pero nunca llegan a él. El retado manda
   * al compañero, en cuanto lo captura, cada Pokémon que el compañero ha capturado.
   */
  caught: 0xf0,
  /** Una Ball que ha lanzado el compañero (su objeto): su juego no la resta, y el del retado sí. Y una suya que se ha devuelto. */
  ball: 0xf1,
  ballBack: 0xf2,
} as const;
/** El objeto más alto que puede ser una Ball. */
const MAX_BALL = 0x1ff;
/** Desde aquí, los tipos son de ss-link y no del juego. */
export const RESERVED = 0xf0;
/** Antes de los que siguen a este hace falta que el combate haya creado su tabla de paquetes; y antes de las órdenes, sus cuatro Pokémon. */
const FIRST_OF_BATTLE = PACKET.close;

/** El tamaño exacto de cada tipo: el juego los copia en sitios de tamaño fijo. Los de las órdenes lo dicen ellos. */
const PARTY_SIZE = PARTY.mons + PARTY.max * PARTY.mon;
const SIZES: ReadonlyMap<number, number> = new Map([
  [16, 1],
  [17, 1],
  [18, 2],
  [22, 0],
  [24, 4],
  [25, 32],
  [26, 52],
  [27, PARTY_SIZE],
  [28, 1000],
  [29, 52],
  [30, 52],
  [31, PARTY_SIZE],
  [32, PARTY_SIZE],
  [33, 136],
]);
const PARTIES = [27, 31, 32];
/** En una orden: hacia quién va (0 a 2), de qué Pokémon del campo es (0 a 3) y el tamaño de lo demás. */
const ACTION = { header: 4, maxBody: 255 };

/**
 * Si un paquete que llega de otro jugador se le puede dar al juego sin peligro: de un tipo de los de un combate, con su
 * tamaño justo y, si es un equipo, con todos sus Pokémon bien cifrados.
 */
export function isSafe({ from, type, data }: GamePacket): boolean {
  if (from !== 0 && from !== 1) return false;
  if (type === PACKET.caught) {
    // Va a la partida del compañero: un Pokémon entero, que no sea un huevo y con un nivel posible.
    const mon = from === 0 && data.length === PARTY.mon ? decodePartyPk4(data) : null;
    return mon !== null && !mon.egg && mon.level >= 1 && mon.level <= 100;
  }
  if (type === PACKET.ball || type === PACKET.ballBack)
    return from === 0 && data.length === 2 && (data[0] | (data[1] << 8)) > 0 && (data[0] | (data[1] << 8)) <= MAX_BALL;
  if (type >= RESERVED) return false;
  if (type === PACKET.action) {
    const body = data.length - ACTION.header;
    return body > 0 && body <= ACTION.maxBody && data[0] <= 2 && data[1] <= 3 && (data[2] | (data[3] << 8)) === body;
  }
  if (SIZES.get(type) !== data.length) return false;
  if (type === PACKET.one) return data[0] <= 1;
  if (type === PACKET.close) return from === 0;
  return !PARTIES.includes(type) || isParty(data);
}

function isParty(data: Uint8Array): boolean {
  const count = new DataView(data.buffer, data.byteOffset).getUint32(PARTY.count, true);
  if (count < 1 || count > PARTY.max) return false;
  return Array.from({ length: count }, (_, i) => data.slice(PARTY.mons + i * PARTY.mon, PARTY.mons + (i + 1) * PARTY.mon)).every(
    (raw) => decodePartyPk4(raw) !== null,
  );
}

/** Lo que hay en la cola de salida. Null si no tiene sentido: entonces hay que dejar el combate. */
export function readOut(bytes: Uint8Array, from: number): GamePacket[] | null {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const packets: GamePacket[] = [];
  for (let at = 0; at < bytes.length;) {
    if (at + 4 > bytes.length) return null;
    const [type, size] = [dv.getUint16(at, true), dv.getUint16(at + 2, true)];
    if (at + 4 + size > bytes.length) return null;
    packets.push({ from, type, data: bytes.slice(at + 4, at + 4 + size) });
    at += (size + 7) & ~3;
  }
  return packets;
}

/** Qué puede recibir el juego ahora mismo. */
export interface Ready {
  /** El combate ya ha creado su tabla de paquetes. */
  commands: boolean;
  /** Y sus cuatro Pokémon. */
  battlers: boolean;
}

/**
 * Saca de `inbox` los que el juego puede recibir ya, sin saltarse el orden, y los pone como los espera. Tras un «todos han
 * llegado» no va nada más: el juego da un paso por fotograma y tiene que verlo antes que el siguiente.
 *
 * El juego da el combate a quien tenga la versión más nueva y, si empatan, al jugador 0. Entre dos ediciones o idiomas podría
 * tocarle al compañero, y aquí lo lleva siempre el retado: la versión llega a cero de los dos (ADR 0038).
 */
export function takeIn(inbox: GamePacket[], ready: Ready): { bytes: Uint8Array; pause: boolean } {
  const parts: GamePacket[] = [];
  let size = 0;
  let pause = false;
  while (inbox.length > 0 && !pause) {
    const [{ type, data }] = inbox;
    if (type >= RESERVED) {
      inbox.shift(); // de ss-link: no es para el juego
      continue;
    }
    const length = (data.length + 11) & ~3;
    if (size + length > IN_ROOM || (type >= FIRST_OF_BATTLE && !ready.commands) || (type === PACKET.action && !ready.battlers)) break;
    parts.push(inbox.shift()!);
    size += length;
    pause = type === PACKET.all;
  }
  const bytes = new Uint8Array(size);
  const dv = new DataView(bytes.buffer);
  let at = 0;
  for (const { from, type, data } of parts) {
    dv.setUint16(at, from, true);
    dv.setUint16(at + 2, type, true);
    dv.setUint16(at + 4, data.length, true);
    if (type !== PACKET.version) bytes.set(data, at + 8);
    at += (data.length + 11) & ~3;
  }
  return { bytes, pause };
}
