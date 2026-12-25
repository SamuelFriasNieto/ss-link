import type { PartyMon } from '../mon';
import { BLOCKS_END, BLOCKS_START, crypt, MOVE_SLOTS, OFF, openMon, sealMon, shuffle } from '../pk45';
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
  return { trainerId: dv.getUint32(OFF.trainerId, true), exp: dv.getUint32(OFF.exp, true), language: dv.getUint8(OFF.language), moves: [0, 1, 2, 3].map((i) => dv.getUint16(OFF.moves + i * 2, true)) };
}

/** Lo que cura un Centro Pokémon: los PS, el estado (0: ninguno) y, de cada movimiento, sus PP y sus Más PP (0 a 3). */
export interface MonCare {
  egg: boolean;
  hp: number;
  maxHp: number;
  status: number;
  moves: { id: number; pp: number; ppUps: number }[];
}

/** Lo que `decodePartyPk4` no cuenta: hace falta para saber si un Pokémon necesita curarse. Null si no es un Pokémon. */
export function monCare(raw: Uint8Array): MonCare | null {
  const mon = decodePartyPk4(raw);
  if (!mon) return null;
  const buf = raw.slice();
  const dv = new DataView(buf.buffer);
  crypt(buf, BLOCKS_START, BLOCKS_END, dv.getUint16(OFF.checksum, true));
  shuffle(buf, mon.pid, true);
  crypt(buf, BLOCKS_END, PK4_PARTY_SIZE, mon.pid);
  const moves: MonCare['moves'] = [];
  for (let i = 0; i < MOVE_SLOTS; i++) {
    const id = dv.getUint16(OFF.moves + i * 2, true);
    if (id !== 0) moves.push({ id, pp: dv.getUint8(OFF.pp + i), ppUps: dv.getUint8(OFF.ppUps + i) });
  }
  return { egg: mon.egg, hp: mon.hp, maxHp: mon.maxHp, status: dv.getUint32(OFF.status, true), moves };
}

/** Los PP máximos de un movimiento: cada Más PP suma un quinto de los base, sin decimales. */
export const maxPp = (base: number, ppUps: number): number => base + Math.floor((base * ppUps) / 5);

/**
 * Si un Centro Pokémon no tendría nada que curarle: todos los PS, sin estado y los PP al máximo. `basePp` da los PP base
 * de un movimiento, o null si no se saben: entonces no se puede decir que sí. Un huevo no se cura: siempre lo está.
 */
export function isHealthy(mon: MonCare, basePp: (move: number) => number | null): boolean {
  if (mon.egg) return true;
  if (mon.hp !== mon.maxHp || mon.status !== 0) return false;
  return mon.moves.every((m) => {
    const base = basePp(m.id);
    return base !== null && m.pp >= maxPp(base, m.ppUps);
  });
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
