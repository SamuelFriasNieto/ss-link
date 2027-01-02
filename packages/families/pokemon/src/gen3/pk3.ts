import abilities from '../../data/abilities-gen3.json';
import type { MonMove, PartyMon, StatSet } from '../mon';
import type { MonCare } from '../party-care';
import { MOVE_SLOTS, shuffle, STAT_ORDER } from '../pk45';
import { internalSpecies3, nationalSpecies3 } from './species3';
import { decodeText3, encodeText3 } from './text3';

/** Tamaño de un Pokémon del equipo en la 3.ª generación: los 80 bytes de la caja y 20 de combate. */
export const PK3_PARTY_SIZE = 100;

/** Dónde va cada dato, con los cuatro bloques ya descifrados y en orden. Lo de antes y la zona de combate no van cifrados. */
const OFF = {
  pid: 0x00,
  trainerId: 0x04,
  nickname: 0x08,
  language: 0x12,
  flags: 0x13,
  checksum: 0x1c,
  species: 0x20,
  item: 0x22,
  /** Los Más PP, dos bits por movimiento. */
  ppUps: 0x28,
  moves: 0x2c,
  pp: 0x34,
  evs: 0x38,
  /** IVs de 5 bits; el 30 es que es un huevo, y el 31, cuál de las dos habilidades de su especie tiene. */
  ivs: 0x48,
  status: 0x50,
  level: 0x54,
  hp: 0x56,
  maxHp: 0x58,
  /** Ataque, Defensa, Velocidad, At. Esp. y Def. Esp. */
  stats: 0x5a,
};
const BLOCKS_START = 0x20;
const BLOCKS_END = 0x50;
const BLOCK_SIZE = 12;
const NICKNAME_SIZE = 10;
const JAPANESE = 1;
/** Los bits de `flags`: el juego lo da por roto («Huevo malo»), hay un Pokémon, y es un huevo. */
const BAD_EGG = 1;
const HAS_SPECIES = 2;
const IS_EGG = 4;
const EGG_BIT = 30;
const ABILITY_BIT = 31;
const NATURES = 25;
/** Los estados caben en 12 bits. */
const STATUS_MAX = 0xfff;
const UNOWN = 201;
const DEOXYS = 386;
/** En la 3.ª la forma de Deoxys la pone el juego, y no el Pokémon: en Esmeralda es siempre la de Velocidad. */
const DEOXYS_SPEED = 3;

/** Las dos habilidades de cada especie; la misma dos veces si solo tiene una. */
const ABILITIES = abilities as ([number, number] | null)[];

/** Un Pokémon del equipo de la 3.ª generación. */
export type PartyMon3 = PartyMon & { generation: 3 };

const viewOf = (buf: Uint8Array) => new DataView(buf.buffer, buf.byteOffset, buf.byteLength);

/** Cifra o descifra los bloques, en el sitio: es la misma operación. */
function crypt3(buf: Uint8Array): void {
  const dv = viewOf(buf);
  const key = dv.getUint32(OFF.pid, true) ^ dv.getUint32(OFF.trainerId, true);
  for (let i = BLOCKS_START; i < BLOCKS_END; i += 4) dv.setUint32(i, dv.getUint32(i, true) ^ key, true);
}

/** Los órdenes son los de las demás generaciones, pero aquí lo elige el PID entero: `shuffle` lo mira en los bits 13 a 17 y espera los bloques en el 8. */
const shuffle3 = (buf: Uint8Array, pid: number, toPlain: boolean) => shuffle(buf.subarray(BLOCKS_START - 8), (pid % 24) << 13, toPlain, BLOCK_SIZE);

function checksum3(buf: Uint8Array): number {
  const dv = viewOf(buf);
  let sum = 0;
  for (let i = BLOCKS_START; i < BLOCKS_END; i += 2) sum = (sum + dv.getUint16(i, true)) & 0xffff;
  return sum;
}

/** La letra de un Unown: dos bits de cada byte del PID. */
const unownForm = (pid: number) => (((pid >>> 18) & 0xc0) | ((pid >>> 12) & 0x30) | ((pid >>> 6) & 0x0c) | (pid & 3)) % 28;

/** Si los bytes son de un Pokémon que el juego da por roto. */
export const isBadEgg3 = (raw: Uint8Array): boolean => (raw[OFF.flags] & BAD_EGG) !== 0;

/** Los bytes de un Pokémon del equipo ya descifrados y en orden, o null si no lo es o si el juego lo tiene a medio descifrar. */
function openPk3(raw: Uint8Array): { buf: Uint8Array; dv: DataView; species: number } | null {
  if (raw.length !== PK3_PARTY_SIZE || isBadEgg3(raw)) return null;
  const buf = new Uint8Array(raw);
  const dv = viewOf(buf);
  const u16 = (at: number) => dv.getUint16(at, true);
  const pid = dv.getUint32(OFF.pid, true);
  crypt3(buf);
  if (checksum3(buf) !== u16(OFF.checksum)) return null;
  shuffle3(buf, pid, true);

  const species = nationalSpecies3(u16(OFF.species));
  if (species === null) return null;
  const [level, hp, maxHp] = [buf[OFF.level], u16(OFF.hp), u16(OFF.maxHp)];
  if (dv.getUint32(OFF.status, true) > STATUS_MAX || level < 1 || level > 100 || maxHp < 1 || maxHp > 999 || hp > maxHp) return null;
  return { buf, dv, species };
}

/** Dónde va en un Pokémon abierto con `editPk3` lo que cambia al ganar experiencia. */
export const PK3 = { ...OFF, exp: 0x24 } as const;

/** El mismo Pokémon con lo que le cambie `edit`, que lo recibe descifrado y en orden. Null si no es un Pokémon. */
export function editPk3(raw: Uint8Array, edit: (plain: DataView) => void): Uint8Array | null {
  const open = openPk3(raw);
  if (!open) return null;
  const { buf, dv } = open;
  edit(dv);
  dv.setUint16(OFF.checksum, checksum3(buf), true);
  shuffle3(buf, dv.getUint32(OFF.pid, true), false);
  crypt3(buf);
  return buf;
}

/** Descodifica un Pokémon del equipo de la 3.ª generación, o null si no lo es o si el juego lo tiene a medio descifrar. */
export function decodePartyPk3(raw: Uint8Array): PartyMon3 | null {
  const open = openPk3(raw);
  if (!open) return null;
  const { buf, dv, species } = open;
  const u16 = (at: number) => dv.getUint16(at, true);
  const pid = dv.getUint32(OFF.pid, true);
  const [level, hp, maxHp] = [buf[OFF.level], u16(OFF.hp), u16(OFF.maxHp)];
  const ivWord = dv.getUint32(OFF.ivs, true);
  const [stats, ivs, evs] = [{}, {}, {}] as [StatSet, StatSet, StatSet];
  STAT_ORDER.forEach((stat, i) => {
    stats[stat] = i === 0 ? maxHp : u16(OFF.stats + (i - 1) * 2);
    ivs[stat] = (ivWord >>> (i * 5)) & 31;
    evs[stat] = buf[OFF.evs + i];
  });
  const moves: MonMove[] = [];
  for (let i = 0; i < MOVE_SLOTS; i++) {
    const id = u16(OFF.moves + i * 2);
    if (id) moves.push({ id, pp: buf[OFF.pp + i] });
  }
  return {
    generation: 3,
    pid,
    species,
    // El mote de un huevo está siempre en japonés, sea del idioma que sea el juego.
    nickname: decodeText3(buf.subarray(OFF.nickname, OFF.nickname + NICKNAME_SIZE), buf[OFF.language] === JAPANESE),
    level,
    hp,
    maxHp,
    form: species === UNOWN ? unownForm(pid) : species === DEOXYS ? DEOXYS_SPEED : 0,
    egg: ((ivWord >>> EGG_BIT) & 1) === 1,
    nature: pid % NATURES,
    ability: ABILITIES[species]![ivWord >>> ABILITY_BIT],
    stats,
    ivs,
    evs,
    item: u16(OFF.item),
    moves,
  };
}

/** Lo que necesita curarse de un Pokémon del equipo de la 3.ª generación, como `monCare`. */
export function monCare3(raw: Uint8Array): MonCare | null {
  const open = openPk3(raw);
  if (!open) return null;
  const { buf, dv } = open;
  const moves: MonCare['moves'] = [];
  for (let i = 0; i < MOVE_SLOTS; i++) {
    const id = dv.getUint16(OFF.moves + i * 2, true);
    if (id) moves.push({ id, pp: buf[OFF.pp + i], ppUps: (buf[OFF.ppUps] >> (i * 2)) & 3 });
  }
  const egg = ((dv.getUint32(OFF.ivs, true) >>> EGG_BIT) & 1) === 1;
  return { egg, hp: dv.getUint16(OFF.hp, true), maxHp: dv.getUint16(OFF.maxHp, true), status: dv.getUint32(OFF.status, true), moves };
}

/**
 * Codifica un Pokémon del equipo de la 3.ª generación, con el entrenador 0. La naturaleza y la forma no se escriben (salen del
 * PID y de la especie), de la habilidad va cuál de las dos es, y `maxHp` manda sobre `stats.hp`.
 */
export function encodePartyPk3(mon: PartyMon): Uint8Array {
  const species = internalSpecies3(mon.species);
  if (species === null) throw new Error(`La especie ${mon.species} no existe en la 3.ª generación`);
  const buf = new Uint8Array(PK3_PARTY_SIZE);
  const dv = viewOf(buf);
  dv.setUint32(OFF.pid, mon.pid >>> 0, true);
  buf.fill(0xff, OFF.nickname, OFF.nickname + NICKNAME_SIZE);
  buf.set(encodeText3(mon.nickname).subarray(0, NICKNAME_SIZE), OFF.nickname);
  buf[OFF.flags] = HAS_SPECIES | (mon.egg ? IS_EGG : 0);
  dv.setUint16(OFF.species, species, true);
  dv.setUint16(OFF.item, mon.item, true);
  mon.moves.slice(0, MOVE_SLOTS).forEach(({ id, pp }, i) => {
    dv.setUint16(OFF.moves + i * 2, id, true);
    buf[OFF.pp + i] = pp;
  });
  const [first, second] = ABILITIES[mon.species]!;
  let ivWord = (mon.egg ? 1 << EGG_BIT : 0) | (mon.ability === second && second !== first ? 1 << ABILITY_BIT : 0);
  STAT_ORDER.forEach((stat, i) => {
    ivWord |= (mon.ivs[stat] & 31) << (i * 5);
    buf[OFF.evs + i] = mon.evs[stat];
    dv.setUint16(OFF.maxHp + i * 2, i === 0 ? mon.maxHp : mon.stats[stat], true);
  });
  dv.setUint32(OFF.ivs, ivWord >>> 0, true);
  buf[OFF.level] = mon.level;
  dv.setUint16(OFF.hp, mon.hp, true);
  dv.setUint16(OFF.checksum, checksum3(buf), true);
  shuffle3(buf, mon.pid >>> 0, false);
  crypt3(buf);
  return buf;
}
