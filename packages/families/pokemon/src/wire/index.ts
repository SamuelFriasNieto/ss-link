// Formato común de red de la familia Pokémon (ADR 0006). Cambiar algo aquí es cambiar un contrato.
import { PK4_PARTY_SIZE } from '../gen4/pk4';

export const WIRE_PROTOCOL = 1;

/** Un Pokémon en la red: los 236 bytes del formato PK4 (común a los juegos de Gen 4), en base64. */
export interface WirePokemon {
  protocol: 1;
  format: 'pk4';
  data: string;
}

/** Posición de un jugador; `world` agrupa los mapas que se pueden compartir (p. ej. 'johto', 'sinnoh'). */
export interface WirePosition {
  protocol: 1;
  world: string;
  mapId: number;
  x: number;
  y: number;
}

const toBase64 = (bytes: Uint8Array) => btoa(Array.from(bytes, (b) => String.fromCharCode(b)).join(''));
const fromBase64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

export function toWire(raw: Uint8Array): WirePokemon {
  return { protocol: WIRE_PROTOCOL, format: 'pk4', data: toBase64(raw) };
}

export function fromWire(w: WirePokemon): Uint8Array {
  if (w.protocol !== WIRE_PROTOCOL) throw new Error(`Protocolo de red desconocido: ${w.protocol}`);
  if (w.format !== 'pk4') throw new Error(`Formato de Pokémon desconocido: ${w.format}`);
  const raw = fromBase64(w.data);
  if (raw.length !== PK4_PARTY_SIZE) throw new Error(`Un Pokémon PK4 de equipo ocupa ${PK4_PARTY_SIZE} bytes, no ${raw.length}`);
  return raw;
}

/** La presencia en el mapa solo se muestra si los dos jugadores están en el mismo mundo. */
export function sameWorld(a: WirePosition, b: WirePosition): boolean {
  return a.world === b.world;
}
