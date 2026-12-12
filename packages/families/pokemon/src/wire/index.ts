// Formato común de red de la familia Pokémon (ADR 0006, 0015). Cambiar algo aquí es cambiar un contrato.
import { isRoomId, withoutHidden } from '@ss-link/core';
import { MAX_SPECIES, PK4_PARTY_SIZE, type PartyMon } from '../gen4/pk4';

export const WIRE_PROTOCOL = 1;

/** Un Pokémon completo en la red, para intercambios: los 236 bytes del formato PK4 (común a Gen 4), en base64. */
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

/**
 * Resumen de un Pokémon del equipo (ADR 0015): solo lo que se muestra. No reparte por la sala los ids del entrenador,
 * los IVs ni los movimientos, que sí van en el PK4 completo (`WirePokemon`).
 */
export interface WirePartyMon {
  pid: number;
  species: number;
  nickname: string;
  level: number;
  hp: number;
  maxHp: number;
}

/** Un equipo tiene como mucho 6 Pokémon. */
export const WIRE_PARTY_MAX = 6;
const NICKNAME_MAX = 12;
const MAX_HP = 999;
const MAX_COORD = 0xffff;

type Obj = Record<string, unknown>;
const isObj = (x: unknown): x is Obj => typeof x === 'object' && x !== null && !Array.isArray(x);
const isInt = (x: unknown, min: number, max: number): x is number => Number.isInteger(x) && (x as number) >= min && (x as number) <= max;

export const toWirePartyMon = (m: PartyMon): WirePartyMon => ({
  pid: m.pid,
  species: m.species,
  nickname: m.nickname,
  level: m.level,
  hp: m.hp,
  maxHp: m.maxHp,
});

/** Un resumen de Pokémon que llega de otro jugador, con solo los campos conocidos, o null si algo no cuadra. */
export function parseWirePartyMon(x: unknown): WirePartyMon | null {
  if (!isObj(x)) return null;
  const { pid, species, nickname, level, hp, maxHp } = x;
  if (!isInt(pid, 0, 0xffffffff) || !isInt(species, 1, MAX_SPECIES) || !isInt(level, 1, 100)) return null;
  if (!isInt(maxHp, 1, MAX_HP) || !isInt(hp, 0, maxHp)) return null;
  if (typeof nickname !== 'string' || nickname.length > NICKNAME_MAX * 2) return null;
  const chars = Array.from(nickname).length;
  if (chars < 1 || chars > NICKNAME_MAX || withoutHidden(nickname) !== nickname) return null;
  return { pid, species, nickname, level, hp, maxHp };
}

/** Una posición que llega de otro jugador, con solo los campos conocidos, o null si algo no cuadra. */
export function parseWirePosition(x: unknown): WirePosition | null {
  if (!isObj(x) || x.protocol !== WIRE_PROTOCOL || !isRoomId(x.world)) return null;
  const { mapId, x: px, y } = x;
  if (!isInt(mapId, 0, MAX_COORD) || !isInt(px, 0, MAX_COORD) || !isInt(y, 0, MAX_COORD)) return null;
  return { protocol: WIRE_PROTOCOL, world: x.world, mapId, x: px, y };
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
