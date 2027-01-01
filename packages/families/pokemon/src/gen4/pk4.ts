import type { PartyMon } from '../mon';
import { careOf, type MonCare } from '../party-care';
import { BLOCKS_END, BLOCKS_START, crypt, isSoundMon, OFF, openMon, sealMon, shuffle } from '../pk45';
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

/** Las dos Balls: la de siempre y la que HG/SS apunta aparte. */
const [BALL, JOHTO_BALL] = [0x83, 0x86];
const BALL_MAX = 24;

/** Si un Pokémon que llega de otro jugador se puede quedar en la partida (ADR 0082, `isSoundMon`). */
export function isSoundPk4(raw: Uint8Array): boolean {
  const open = openMon(raw, PK4_PARTY_SIZE, MAX_SPECIES);
  return !!open && isSoundMon(raw, open, { at: BALL, max: BALL_MAX }) && open.data.getUint8(JOHTO_BALL) <= BALL_MAX;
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
