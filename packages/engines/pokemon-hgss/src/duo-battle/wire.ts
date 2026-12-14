// Las colas de paquetes entre el juego y la app (ADR 0038): leer lo que el juego manda, y prepararle lo que llega.
import { IN_ROOM } from './program';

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
  /** Cierra el combate de golpe: el juego solo lo usa si se corta la conexión inalámbrica. */
  close: 22,
  /** Las órdenes de cada turno y sus respuestas. */
  action: 23,
  /** Lo que cada uno dice de sí mismo al empezar (su ficha, su equipo…); y entre medias, los rivales, que los manda el retado. */
  firstOwn: 24,
  firstFoes: 29,
  lastOwn: 33,
} as const;
/** Antes de los que siguen a este hace falta que el combate haya creado su tabla de paquetes; y antes de las órdenes, sus cuatro Pokémon. */
const FIRST_OF_BATTLE = PACKET.close;

export const isBattlePacket = (type: number): boolean => (type >= PACKET.arrived && type <= PACKET.one) || (type >= FIRST_OF_BATTLE && type <= PACKET.lastOwn);

/** Lo que hay en la cola de salida. Null si no tiene sentido: entonces hay que dejar el combate. */
export function readOut(bytes: Uint8Array, from: number): GamePacket[] | null {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const packets: GamePacket[] = [];
  for (let at = 0; at < bytes.length; ) {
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
 */
export function takeIn(inbox: GamePacket[], ready: Ready): { bytes: Uint8Array; pause: boolean } {
  const parts: GamePacket[] = [];
  let size = 0;
  let pause = false;
  while (inbox.length > 0 && !pause) {
    const [{ type, data }] = inbox;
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
    bytes.set(data, at + 8);
    at += (data.length + 11) & ~3;
  }
  return { bytes, pause };
}
