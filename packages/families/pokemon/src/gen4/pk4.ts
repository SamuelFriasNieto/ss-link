import type { PartyMon } from '../mon';
import { careOf, type MonCare } from '../party-care';
import { BLOCKS_END, BLOCKS_START, crypt, OFF, openMon, sealMon, shuffle } from '../pk45';
import { decodeText4, encodeText4 } from './text4';

/** Tamaño de un Pokémon del equipo en Gen 4: 136 bytes de datos + 100 de combate. */
export const PK4_PARTY_SIZE = 236;

const NATURES = 25;
/** La última especie de Gen 4 (Arceus). */
export const MAX_SPECIES = 493;

/** Descodifica un Pokémon del equipo, o null si no lo es o si el juego lo tiene a medias (ver `openMon`). */
export function decodePartyPk4(raw: Uint8Array): PartyMon | null {
  const open = openMon(raw, PK4_PARTY_SIZE, MAX_SPECIES);
  return open && { ...open.mon, nickname: decodeText4(open.nickname), nature: open.mon.pid % NATURES };
}

/** De dónde es un Pokémon del equipo, y qué movimientos tiene (0: hueco libre). */
export interface MonOrigin {
  trainerId: number;
  /** Sus puntos de experiencia. */
  exp: number;
  language: number;
  moves: number[];
}

/** Lo que `decodePartyPk4` no cuenta porque no se enseña: hace falta para repartir experiencia. Null si no es un Pokémon. */
export function monOrigin(raw: Uint8Array): MonOrigin | null {
  if (!decodePartyPk4(raw)) return null;
  const buf = raw.slice();
  const dv = new DataView(buf.buffer);
  crypt(buf, BLOCKS_START, BLOCKS_END, dv.getUint16(OFF.checksum, true));
  shuffle(buf, dv.getUint32(OFF.pid, true), true);
  return {
    trainerId: dv.getUint32(OFF.trainerId, true),
    exp: dv.getUint32(OFF.exp, true),
    language: dv.getUint8(OFF.language),
    moves: [0, 1, 2, 3].map((i) => dv.getUint16(OFF.moves + i * 2, true)),
  };
}

/** Lo que necesita curarse de un Pokémon del equipo. Null si no es un Pokémon o el juego lo tiene a medias. */
export const monCare = (raw: Uint8Array): MonCare | null => careOf(openMon(raw, PK4_PARTY_SIZE, MAX_SPECIES));

/** El entrenador original (8 letras con su final) y las dos Balls: la de siempre y la que HG/SS apunta aparte. */
const TRAINER = { at: 0x68, units: 8 };
const NICKNAME = { at: OFF.nickname, units: 11 };
const BALLS = [0x83, 0x86];
const BALL_MAX = 24;
const LANGUAGE_MAX = 8;
/** Las marcas de +0x04: descifrado a medias (los dos primeros bits) y datos rotos («Huevo malo»). */
const UNFIT = 0b111;

/**
 * Si un Pokémon que llega de otro jugador se puede quedar en la partida (ADR 0082). Mira lo que `decodePartyPk4` deja
 * pasar porque solo es para enseñarlo: textos sin final, niveles o Balls que no existen, y las marcas del juego. No dice si es legal.
 */
export function isSoundPk4(raw: Uint8Array): boolean {
  const open = openMon(raw, PK4_PARTY_SIZE, MAX_SPECIES);
  if (!open || (raw[4] & UNFIT) !== 0) return false;
  const { mon, data } = open;
  const text = ({ at, units }: { at: number; units: number }) => Array.from({ length: units }, (_, i) => data.getUint16(at + i * 2, true)).indexOf(0xffff);
  const language = data.getUint8(OFF.language);
  const [ball, johtoBall] = BALLS.map((at) => data.getUint8(at));
  return (
    text(NICKNAME) > 0 &&
    text(TRAINER) > 0 &&
    language >= 1 &&
    language <= LANGUAGE_MAX &&
    ball >= 1 &&
    ball <= BALL_MAX &&
    johtoBall <= BALL_MAX &&
    mon.level >= 1 &&
    mon.level <= 100 &&
    mon.hp <= mon.maxHp &&
    mon.moves.length > 0
  );
}

/** Codifica un Pokémon del equipo. La naturaleza no se escribe (en Gen 4 sale del PID) y `maxHp` manda sobre `stats.hp`. */
export function encodePartyPk4(mon: PartyMon): Uint8Array {
  return sealMon(mon, PK4_PARTY_SIZE, encodeText4(mon.nickname));
}

/** Lo que deja el juego en un hueco del equipo sin Pokémon: no son ceros, sino un Pokémon vacío cifrado. */
export function emptyPartyPk4(): Uint8Array {
  const buf = new Uint8Array(PK4_PARTY_SIZE);
  crypt(buf, BLOCKS_START, BLOCKS_END, 0);
  crypt(buf, BLOCKS_END, PK4_PARTY_SIZE, 0);
  return buf;
}
