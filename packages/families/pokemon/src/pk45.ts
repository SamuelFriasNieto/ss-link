// Lo que comparten un Pokémon de la 4.ª generación (PK4) y uno de la 5.ª (PK5): 8 bytes de cabecera, cuatro bloques de 32
// barajados y cifrados con su suma, y la zona de combate, cifrada con el PID. Cambian el tamaño de esa zona, la tabla de
// caracteres del mote y de dónde sale la naturaleza: eso lo pone cada una (`gen4/pk4.ts`, `gen5/pk5.ts`).
import type { MemoryView } from '@ss-link/core';
import type { MonMove, PartyMon, StatSet } from './mon';

/** Los cuatro bloques. */
export const BLOCKS_START = 0x08;
export const BLOCKS_END = 0x88;
const BLOCK_SIZE = 32;

/** Orden en que aparecen guardados los bloques A-D, según ((pid & 0x3E000) >> 13) % 24. */
const ORDERS = [
  'ABCD',
  'ABDC',
  'ACBD',
  'ACDB',
  'ADBC',
  'ADCB',
  'BACD',
  'BADC',
  'BCAD',
  'BCDA',
  'BDAC',
  'BDCA',
  'CABD',
  'CADB',
  'CBAD',
  'CBDA',
  'CDAB',
  'CDBA',
  'DABC',
  'DACB',
  'DBAC',
  'DBCA',
  'DCAB',
  'DCBA',
];

function orderFor(pid: number): string {
  return ORDERS[((pid & 0x3e000) >>> 13) % 24];
}

/** XOR con el generador lineal congruente de las generaciones 4 a 6, sobre u16 little-endian, en el sitio. */
export function crypt(buf: Uint8Array, start: number, end: number, seed: number): void {
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  let s = seed >>> 0;
  for (let i = start; i < end; i += 2) {
    s = (Math.imul(s, 0x41c64e6d) + 0x6073) >>> 0;
    dv.setUint16(i, dv.getUint16(i, true) ^ (s >>> 16), true);
  }
}

export function checksum(buf: Uint8Array, end = BLOCKS_END, start = BLOCKS_START): number {
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  let sum = 0;
  for (let i = start; i < end; i += 2) sum = (sum + dv.getUint16(i, true)) & 0xffff;
  return sum;
}

/** Reordena los bloques: de guardado a ABCD (`toPlain`) o de ABCD a guardado. */
export function shuffle(buf: Uint8Array, key: number, toPlain: boolean, size = BLOCK_SIZE): void {
  const order = orderFor(key);
  const src = buf.slice(BLOCKS_START, BLOCKS_START + 4 * size);
  for (let pos = 0; pos < 4; pos++) {
    const letter = order.charCodeAt(pos) - 65; // 'A' = 0
    const [from, to] = toPlain ? [pos, letter] : [letter, pos];
    buf.set(src.subarray(from * size, (from + 1) * size), BLOCKS_START + to * size);
  }
}

/** Orden de las estadísticas en los EVs, los IVs y la zona de combate. */
export const STAT_ORDER = ['hp', 'atk', 'def', 'spe', 'spa', 'spd'] as const satisfies readonly (keyof StatSet)[];
export const MOVE_SLOTS = 4;
/** Dónde va cada dato, con los bloques ya descifrados y en orden: igual en las dos generaciones. */
export const OFF = {
  pid: 0x00,
  checksum: 0x06,
  species: 0x08,
  item: 0x0a,
  trainerId: 0x0c,
  exp: 0x10,
  evs: 0x18,
  /** Bloque A, +0x0D. */
  ability: 0x15,
  /** Idioma del juego en el que se consiguió. */
  language: 0x17,
  /** Cuatro u16 seguidos, al principio del bloque B. */
  moves: 0x28,
  /** Los PP que quedan de cada movimiento: cuatro u8 tras los movimientos. */
  pp: 0x30,
  /** Los Más PP usados en cada movimiento (0 a 3): cuatro u8 tras los PP. */
  ppUps: 0x34,
  ivs: 0x38,
  /** Bits 3-7: forma; los de abajo son encuentro fatídico y sexo. */
  form: 0x40,
  nickname: 0x48,
  /** Zona de combate: estado (dormido, envenenado…), u32. Es lo primero de ella. */
  status: 0x88,
  level: 0x8c,
  hp: 0x8e,
  maxHp: 0x90,
  /** Ataque, Defensa, Velocidad, At. Esp. y Def. Esp.: u16 seguidos tras el máximo de PS. */
  stats: 0x92,
};
const IV_BITS = 5;
const IV_MASK = 0x1f;
/** Los estados caben en 12 bits; los 4 de arriba son el contador de la intoxicación. */
const STATUS_MAX = 0xfff;
const EGG_BIT = 30;
const FORM_SHIFT = 3;
/** Lo que ocupa el mote, con su terminador. */
const NICKNAME_UNITS = 11;
const TERMINATOR = 0xffff;

/** Lo que es igual en las dos generaciones. */
type CommonMon = Omit<PartyMon, 'nickname' | 'nature'>;

/**
 * Abre un Pokémon del equipo, o null si no lo es o si el juego lo tiene a medias: lo descifra en su sitio, lo usa y
 * lo vuelve a cifrar. Empieza por la zona de combate, que no tiene suma de comprobación: se nota en su primer dato, el
 * estado, que sale disparatado. `data` son sus bytes descifrados, para lo que es de cada generación.
 */
export function openMon(raw: Uint8Array, size: number, maxSpecies: number): { mon: CommonMon; nickname: Uint16Array; data: DataView } | null {
  if (raw.length !== size) return null;
  const buf = raw.slice();
  const dv = new DataView(buf.buffer);
  const pid = dv.getUint32(OFF.pid, true);
  const sum = dv.getUint16(OFF.checksum, true);

  crypt(buf, BLOCKS_START, BLOCKS_END, sum);
  shuffle(buf, pid, true);
  if (checksum(buf) !== sum) return null;
  crypt(buf, BLOCKS_END, size, pid);
  if (dv.getUint32(OFF.status, true) > STATUS_MAX) return null;

  const species = dv.getUint16(OFF.species, true);
  const maxHp = dv.getUint16(OFF.maxHp, true);
  if (species < 1 || species > maxSpecies || maxHp === 0) return null;

  const nickname = new Uint16Array(NICKNAME_UNITS);
  for (let i = 0; i < NICKNAME_UNITS; i++) nickname[i] = dv.getUint16(OFF.nickname + i * 2, true);

  const ivWord = dv.getUint32(OFF.ivs, true);
  const evs = {} as StatSet;
  const ivs = {} as StatSet;
  const stats = { hp: maxHp } as StatSet;
  STAT_ORDER.forEach((stat, i) => {
    evs[stat] = dv.getUint8(OFF.evs + i);
    ivs[stat] = (ivWord >>> (i * IV_BITS)) & IV_MASK;
    if (i > 0) stats[stat] = dv.getUint16(OFF.stats + (i - 1) * 2, true);
  });

  const moves: MonMove[] = [];
  for (let i = 0; i < MOVE_SLOTS; i++) {
    const id = dv.getUint16(OFF.moves + i * 2, true);
    if (id !== 0) moves.push({ id, pp: dv.getUint8(OFF.pp + i) });
  }
  const mon: CommonMon = {
    pid,
    species,
    level: dv.getUint8(OFF.level),
    hp: dv.getUint16(OFF.hp, true),
    maxHp,
    egg: ((ivWord >>> EGG_BIT) & 1) === 1,
    form: dv.getUint8(OFF.form) >>> FORM_SHIFT,
    ability: dv.getUint8(OFF.ability),
    stats,
    ivs,
    evs,
    item: dv.getUint16(OFF.item, true),
    moves,
  };
  return { mon, nickname, data: dv };
}

/** Cierra un Pokémon del equipo. `maxHp` manda sobre `stats.hp`; `more` escribe lo que es de cada generación, aún sin cifrar. */
export function sealMon(mon: CommonMon, size: number, nickname: Uint16Array, more?: (data: DataView) => void): Uint8Array {
  const buf = new Uint8Array(size);
  const dv = new DataView(buf.buffer);
  dv.setUint32(OFF.pid, mon.pid >>> 0, true);
  dv.setUint16(OFF.species, mon.species, true);
  dv.setUint16(OFF.item, mon.item, true);

  for (let i = 0; i < NICKNAME_UNITS - 1; i++) dv.setUint16(OFF.nickname + i * 2, nickname[i] ?? TERMINATOR, true);
  dv.setUint16(OFF.nickname + (NICKNAME_UNITS - 1) * 2, TERMINATOR, true);

  dv.setUint8(OFF.level, mon.level);
  dv.setUint8(OFF.ability, mon.ability);
  mon.moves.slice(0, MOVE_SLOTS).forEach(({ id, pp }, i) => {
    dv.setUint16(OFF.moves + i * 2, id, true);
    dv.setUint8(OFF.pp + i, pp);
  });
  dv.setUint16(OFF.hp, mon.hp, true);
  dv.setUint16(OFF.maxHp, mon.maxHp, true);

  let ivWord = mon.egg ? 1 << EGG_BIT : 0;
  STAT_ORDER.forEach((stat, i) => {
    dv.setUint8(OFF.evs + i, mon.evs[stat]);
    ivWord |= (mon.ivs[stat] & IV_MASK) << (i * IV_BITS);
    if (i > 0) dv.setUint16(OFF.stats + (i - 1) * 2, mon.stats[stat], true);
  });
  dv.setUint32(OFF.ivs, ivWord >>> 0, true);
  dv.setUint8(OFF.form, (mon.form << FORM_SHIFT) & 0xff);
  more?.(dv);
  return closeMon(buf);
}

/** Cifra, en su sitio, un Pokémon con los datos ya puestos: su suma de comprobación, el orden de sus bloques y las dos partes. */
export function closeMon(buf: Uint8Array): Uint8Array {
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.length);
  const [pid, sum] = [dv.getUint32(OFF.pid, true), checksum(buf)];
  dv.setUint16(OFF.checksum, sum, true);
  shuffle(buf, pid, false);
  crypt(buf, BLOCKS_START, BLOCKS_END, sum);
  crypt(buf, BLOCKS_END, buf.length, pid);
  return buf;
}

/** Marcas del juego en +0x04 de cada Pokémon: la del bit 2 es que sus datos están rotos («Huevo malo»). */
const FLAGS = 4;
const BROKEN = 0b100;

/**
 * Los bytes cifrados de un Pokémon que el juego tiene a medio descifrar o a medio cifrar, o null si no se sabe cómo eran.
 *
 * El juego lo hace en su sitio, palabra a palabra y en orden, así que de los cuatro bloques una parte está cifrada y la otra
 * no: dónde está el corte lo dice la suma de comprobación, y si cuadra con dos contenidos distintos no se adivina. Con los
 * bloques a medias, la zona de combate está entera, cifrada o no: es lo primero que el juego abre y lo primero que cierra.
 * Con ellos abiertos del todo puede ser ella la que esté a medias, y no tiene suma: solo vale si también está abierta.
 *
 * No sirve para saber si se puede escribir encima ni para mandar esos bytes a nadie: los de la memoria siguen a medias.
 */
function mendMon(raw: Uint8Array): Uint8Array | null {
  const dv = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
  const sum = dv.getUint16(OFF.checksum, true);
  const flipped = raw.slice(); // descifrado lo que está cifrado, y al revés
  crypt(flipped, BLOCKS_START, BLOCKS_END, sum);
  if (checksum(flipped) === sum) return null; // los bloques están bien: lo que está a medias es la zona de combate

  let blocks: Uint8Array | null = null; // descifrados
  for (let cut = BLOCKS_START + 2; cut <= BLOCKS_END; cut += 2) {
    // Abriéndolo, lo descifrado es el principio; cerrándolo, el final.
    for (const [start, end] of [[raw, flipped], [flipped, raw]]) {
      const found = end.slice(BLOCKS_START, BLOCKS_END);
      found.set(start.subarray(BLOCKS_START, cut));
      if (checksum(found, found.length, 0) !== sum) continue;
      if (blocks?.some((byte, i) => byte !== found[i])) return null;
      blocks = found;
    }
  }
  if (!blocks) return null;

  const open = dv.getUint32(OFF.status, true) <= STATUS_MAX;
  if (!open && checksum(raw) === sum) return null;
  const mended = raw.slice();
  mended.set(blocks, BLOCKS_START);
  crypt(mended, BLOCKS_START, BLOCKS_END, sum);
  if (open) crypt(mended, BLOCKS_END, raw.length, dv.getUint32(OFF.pid, true));
  return mended;
}

/**
 * Los `count` Pokémon seguidos desde `first`. Al que el juego tiene a medias lo recompone (`mendMon`). Si no puede, sigue
 * como estaba en `before`, la lectura anterior (se reconoce por su PID, que no va cifrado), y si tampoco estaba, lo omite.
 */
export function readMons(
  view: MemoryView,
  first: number,
  count: number,
  size: number,
  decode: (raw: Uint8Array) => PartyMon | null,
  before: readonly PartyMon[],
): PartyMon[] {
  const mons: PartyMon[] = [];
  for (let i = 0; i < count; i++) {
    const at = first + i * size;
    const raw = view.bytes(at, size);
    const broken = raw !== null && (raw[FLAGS] & BROKEN) !== 0;
    let mon = raw && decode(raw);
    if (raw && !mon && !broken) {
      const mended = mendMon(raw);
      mon = (mended && decode(mended)) ?? before.find((m) => m.pid === view.u32(at)) ?? null;
    }
    if (mon) mons.push(mon);
  }
  return mons;
}
