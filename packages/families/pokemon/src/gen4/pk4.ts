import { decodeText4, encodeText4 } from './text4';

/** Tamaño de un Pokémon del equipo en Gen 4: 136 bytes de datos + 100 de combate. */
export const PK4_PARTY_SIZE = 236;

/** Un valor por estadística: PS, Ataque, Defensa, At. Esp., Def. Esp. y Velocidad. */
export interface StatSet {
  hp: number;
  atk: number;
  def: number;
  spa: number;
  spd: number;
  spe: number;
}

/** Un movimiento que sabe un Pokémon, por su número (ver `moveName`), con los PP que le quedan. */
export interface MonMove {
  id: number;
  pp: number;
}

/** Orden de las estadísticas en los EVs, los IVs y la zona de combate del PK4 de Gen 4. */
const PK4_STAT_ORDER = ['hp', 'atk', 'def', 'spe', 'spa', 'spd'] as const satisfies readonly (keyof StatSet)[];

export interface PartyMon {
  pid: number;
  species: number;
  nickname: string;
  level: number;
  hp: number;
  maxHp: number;
  /** Forma (Deoxys, Giratina, Rotom, Unown…); 0 es la normal. Cambia las stats base de algunas especies. */
  form: number;
  /** Un huevo: el juego no enseña sus datos. */
  egg: boolean;
  /** Naturaleza, de 0 a 24 (en Gen 4, el PID módulo 25). Ver `natureInfo`. */
  nature: number;
  /** Habilidad (número de Gen 3-4; 0 si no tiene). Ver `abilityName`. */
  ability: number;
  /** Estadísticas calculadas; `stats.hp` es el máximo de PS (igual que `maxHp`). */
  stats: StatSet;
  ivs: StatSet;
  evs: StatSet;
  /** El objeto que lleva, por su número en los juegos de la cuarta generación; 0 es ninguno. Ver `itemName`. */
  item: number;
  /** Los movimientos que sabe, en su orden (hasta 4, sin huecos vacíos), con los PP que le quedan. Solo local: no viaja por la sala. */
  moves: MonMove[];
}

const BLOCKS_START = 0x08;
const BLOCKS_END = 0x88;
const BLOCK_SIZE = 32;
const MOVE_SLOTS = 4;
const OFF = {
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
const NATURES = 25;
const NICKNAME_UNITS = 11;
/** La última especie de Gen 4 (Arceus). */
export const MAX_SPECIES = 493;

/** Orden en que aparecen guardados los bloques A-D, según ((pid & 0x3E000) >> 13) % 24. */
const ORDERS = [
  'ABCD', 'ABDC', 'ACBD', 'ACDB', 'ADBC', 'ADCB', 'BACD', 'BADC', 'BCAD', 'BCDA', 'BDAC', 'BDCA',
  'CABD', 'CADB', 'CBAD', 'CBDA', 'CDAB', 'CDBA', 'DABC', 'DACB', 'DBAC', 'DBCA', 'DCAB', 'DCBA',
];

function orderFor(pid: number): string {
  return ORDERS[((pid & 0x3e000) >>> 13) % 24];
}

/** XOR con el generador lineal congruente de Gen 4, sobre u16 little-endian, en el sitio. */
function crypt(buf: Uint8Array, start: number, end: number, seed: number): void {
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  let s = seed >>> 0;
  for (let i = start; i < end; i += 2) {
    s = (Math.imul(s, 0x41c64e6d) + 0x6073) >>> 0;
    dv.setUint16(i, dv.getUint16(i, true) ^ (s >>> 16), true);
  }
}

function checksum(buf: Uint8Array): number {
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  let sum = 0;
  for (let i = BLOCKS_START; i < BLOCKS_END; i += 2) sum = (sum + dv.getUint16(i, true)) & 0xffff;
  return sum;
}

/** Reordena los bloques: de guardado a ABCD (`toPlain`) o de ABCD a guardado. */
function shuffle(buf: Uint8Array, pid: number, toPlain: boolean): void {
  const order = orderFor(pid);
  const src = buf.slice(BLOCKS_START, BLOCKS_END);
  for (let pos = 0; pos < 4; pos++) {
    const letter = order.charCodeAt(pos) - 65; // 'A' = 0
    const [from, to] = toPlain ? [pos, letter] : [letter, pos];
    buf.set(src.subarray(from * BLOCK_SIZE, (from + 1) * BLOCK_SIZE), BLOCKS_START + to * BLOCK_SIZE);
  }
}

/**
 * Descodifica un Pokémon del equipo, o null si no lo es o si el juego lo tiene a medias: lo descifra en su sitio, lo usa y
 * lo vuelve a cifrar. Empieza por la zona de combate, que no tiene suma de comprobación: se nota en su primer dato, el
 * estado, que sale disparatado.
 */
export function decodePartyPk4(raw: Uint8Array): PartyMon | null {
  if (raw.length !== PK4_PARTY_SIZE) return null;
  const buf = raw.slice();
  const dv = new DataView(buf.buffer);
  const pid = dv.getUint32(OFF.pid, true);
  const sum = dv.getUint16(OFF.checksum, true);

  crypt(buf, BLOCKS_START, BLOCKS_END, sum);
  shuffle(buf, pid, true);
  if (checksum(buf) !== sum) return null;
  crypt(buf, BLOCKS_END, PK4_PARTY_SIZE, pid);
  if (dv.getUint32(OFF.status, true) > STATUS_MAX) return null;

  const species = dv.getUint16(OFF.species, true);
  const maxHp = dv.getUint16(OFF.maxHp, true);
  if (species < 1 || species > MAX_SPECIES || maxHp === 0) return null;

  const nick = new Uint16Array(NICKNAME_UNITS);
  for (let i = 0; i < NICKNAME_UNITS; i++) nick[i] = dv.getUint16(OFF.nickname + i * 2, true);

  const ivWord = dv.getUint32(OFF.ivs, true);
  const evs = {} as StatSet;
  const ivs = {} as StatSet;
  const stats = { hp: maxHp } as StatSet;
  PK4_STAT_ORDER.forEach((stat, i) => {
    evs[stat] = dv.getUint8(OFF.evs + i);
    ivs[stat] = (ivWord >>> (i * IV_BITS)) & IV_MASK;
    if (i > 0) stats[stat] = dv.getUint16(OFF.stats + (i - 1) * 2, true);
  });

  const moves: MonMove[] = [];
  for (let i = 0; i < MOVE_SLOTS; i++) {
    const id = dv.getUint16(OFF.moves + i * 2, true);
    if (id !== 0) moves.push({ id, pp: dv.getUint8(OFF.pp + i) });
  }
  return {
    pid,
    species,
    nickname: decodeText4(nick),
    level: dv.getUint8(OFF.level),
    hp: dv.getUint16(OFF.hp, true),
    maxHp,
    egg: ((ivWord >>> EGG_BIT) & 1) === 1,
    form: dv.getUint8(OFF.form) >>> FORM_SHIFT,
    nature: pid % NATURES,
    ability: dv.getUint8(OFF.ability),
    stats,
    ivs,
    evs,
    item: dv.getUint16(OFF.item, true),
    moves,
  };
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
  const buf = new Uint8Array(PK4_PARTY_SIZE);
  const dv = new DataView(buf.buffer);
  dv.setUint32(OFF.pid, mon.pid >>> 0, true);
  dv.setUint16(OFF.species, mon.species, true);
  dv.setUint16(OFF.item, mon.item, true);

  const nick = encodeText4(mon.nickname).subarray(0, NICKNAME_UNITS);
  for (let i = 0; i < NICKNAME_UNITS; i++) dv.setUint16(OFF.nickname + i * 2, nick[i] ?? 0xffff, true);
  if (nick.length === NICKNAME_UNITS) dv.setUint16(OFF.nickname + (NICKNAME_UNITS - 1) * 2, 0xffff, true);

  dv.setUint8(OFF.level, mon.level);
  dv.setUint8(OFF.ability, mon.ability);
  mon.moves.slice(0, MOVE_SLOTS).forEach(({ id, pp }, i) => {
    dv.setUint16(OFF.moves + i * 2, id, true);
    dv.setUint8(OFF.pp + i, pp);
  });
  dv.setUint16(OFF.hp, mon.hp, true);
  dv.setUint16(OFF.maxHp, mon.maxHp, true);

  let ivWord = mon.egg ? 1 << EGG_BIT : 0;
  PK4_STAT_ORDER.forEach((stat, i) => {
    dv.setUint8(OFF.evs + i, mon.evs[stat]);
    ivWord |= (mon.ivs[stat] & IV_MASK) << (i * IV_BITS);
    if (i > 0) dv.setUint16(OFF.stats + (i - 1) * 2, mon.stats[stat], true);
  });
  dv.setUint32(OFF.ivs, ivWord >>> 0, true);
  dv.setUint8(OFF.form, (mon.form << FORM_SHIFT) & 0xff);

  const sum = checksum(buf);
  dv.setUint16(OFF.checksum, sum, true);
  shuffle(buf, mon.pid, false);
  crypt(buf, BLOCKS_START, BLOCKS_END, sum);
  crypt(buf, BLOCKS_END, PK4_PARTY_SIZE, mon.pid);
  return buf;
}

/** Lo que deja el juego en un hueco del equipo sin Pokémon: no son ceros, sino un Pokémon vacío cifrado. */
export function emptyPartyPk4(): Uint8Array {
  const buf = new Uint8Array(PK4_PARTY_SIZE);
  crypt(buf, BLOCKS_START, BLOCKS_END, 0);
  crypt(buf, BLOCKS_END, PK4_PARTY_SIZE, 0);
  return buf;
}
