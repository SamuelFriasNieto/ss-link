import type { MonMove, PartyMon, StatSet } from '../mon';
import { careOf, type MonCare } from '../party-care';
import { checksum, crypt, shuffle, STAT_ORDER } from '../pk45';

const BLOCK_SIZE = 56;
const BOX_SIZE = 8 + 4 * BLOCK_SIZE;
export const MAX_SPECIES_GEN6 = 721;
/** El sexo: 0, macho; 2, no tiene. */
const FEMALE = 1;
export const PK6_PARTY_SIZE = 260;

export type PartyMon6 = PartyMon & { generation: 6 };

/** Dónde va lo que cura un Centro Pokémon, ya descifrado. */
const CARE_AT = { moves: 0x5a, pp: 0x62, ppUps: 0x66, status: 0xe8 };

function openPk6(raw: Uint8Array): { mon: PartyMon6; data: DataView } | null {
  if (raw.length !== PK6_PARTY_SIZE) return null;
  const buf = new Uint8Array(raw);
  const dv = new DataView(buf.buffer);
  const u16 = (at: number) => dv.getUint16(at, true);
  const key = dv.getUint32(0, true);
  // Ambos tramos empiezan con la misma clave, independiente del PID.
  crypt(buf, 8, BOX_SIZE, key);
  if (checksum(buf, BOX_SIZE) !== u16(6)) return null;
  shuffle(buf, key, true, BLOCK_SIZE);
  const species = u16(8);
  const nature = buf[0x1c];
  if (species < 1 || species > MAX_SPECIES_GEN6 || nature > 24) return null;

  // La suma no cubre el combate. En RAM hay copias con solo este tramo en claro.
  crypt(buf, BOX_SIZE, PK6_PARTY_SIZE, key);
  const level = buf[0xec];
  const hp = u16(0xf0);
  const maxHp = u16(0xf2);
  if (dv.getUint32(CARE_AT.status, true) > 0xfff || level < 1 || level > 100 || maxHp < 1 || maxHp > 999 || hp > maxHp) return null;

  let nickname = '';
  for (let i = 0; i < 12; i++) {
    const unit = u16(0x40 + i * 2);
    if (!unit) break;
    nickname += String.fromCharCode(unit);
  }
  const moves: MonMove[] = [];
  for (let i = 0; i < 4; i++) {
    const id = u16(CARE_AT.moves + i * 2);
    if (id) moves.push({ id, pp: buf[CARE_AT.pp + i] });
  }
  const ivWord = dv.getUint32(0x74, true);
  const stats = {} as StatSet;
  const evs = {} as StatSet;
  const ivs = {} as StatSet;
  STAT_ORDER.forEach((stat, i) => {
    stats[stat] = u16(0xf2 + i * 2);
    evs[stat] = buf[0x1e + i];
    ivs[stat] = (ivWord >>> (5 * i)) & 31;
  });
  const mon: PartyMon6 = {
    generation: 6,
    pid: dv.getUint32(0x18, true),
    species,
    nickname,
    level,
    hp,
    maxHp,
    nature,
    stats,
    evs,
    ivs,
    moves,
    item: u16(0x0a),
    ability: buf[0x14],
    ...(buf[0x15] === 4 ? { hiddenAbility: true } : {}),
    ...(((buf[0x1d] >>> 1) & 3) === FEMALE ? { female: true } : {}),
    form: buf[0x1d] >>> 3,
    egg: !!(ivWord & (1 << 30)),
  };
  return { mon, data: dv };
}

export const decodePartyPk6 = (raw: Uint8Array): PartyMon6 | null => openPk6(raw)?.mon ?? null;

/** Un hueco vacío del equipo: todo a cero, y cifrado con la clave 0, que no deja ceros. */
export function emptyPk6(): Uint8Array {
  const buf = new Uint8Array(PK6_PARTY_SIZE);
  crypt(buf, 8, BOX_SIZE, 0);
  crypt(buf, BOX_SIZE, PK6_PARTY_SIZE, 0);
  return buf;
}
const EMPTY = emptyPk6();
export const isEmptyPk6 = (raw: Uint8Array): boolean => raw.length === EMPTY.length && raw.every((b, i) => b === EMPTY[i]);

/** Lo que necesita curarse de un Pokémon del equipo de la 6.ª generación, como `monCare`. */
export const monCare6 = (raw: Uint8Array): MonCare | null => careOf(openPk6(raw), CARE_AT);

/** Cambia datos sueltos de un Pokémon del equipo, sin tocar los demás, como `editPartyPk5`. `change` recibe sus 260 bytes descifrados. Null si no lo es. */
export function editPartyPk6(raw: Uint8Array, change: (data: DataView) => void): Uint8Array | null {
  const open = openPk6(raw);
  if (!open) return null;
  change(open.data);
  const buf = new Uint8Array(open.data.buffer);
  const key = open.data.getUint32(0, true);
  open.data.setUint16(6, checksum(buf, BOX_SIZE), true);
  shuffle(buf, key, false, BLOCK_SIZE);
  crypt(buf, 8, BOX_SIZE, key);
  crypt(buf, BOX_SIZE, PK6_PARTY_SIZE, key);
  return buf;
}

/** Lo que solo se mira en uno que llega de otro jugador. Los textos, con su final, ocupan 13 letras; el idioma 6 no existe. */
const SOUND_AT = { sanity: 0x04, nickname: 0x40, trainer: 0xb0, ball: 0xdc, language: 0xe3 };
const TEXT_UNITS = 13;
const MAX_BALL = 25;
const LANGUAGES = [1, 2, 3, 4, 5, 7, 8];

/** Si un Pokémon que llega de otro jugador se puede quedar en la partida, como `isSoundPk4`. Los movimientos que existen cambian con el juego: los mira el motor. */
export function isSoundPk6(raw: Uint8Array): boolean {
  const open = openPk6(raw);
  if (!open) return false;
  const { data, mon } = open;
  const text = (at: number) => Array.from({ length: TEXT_UNITS }, (_, i) => data.getUint16(at + i * 2, true)).indexOf(0) > 0;
  const ball = data.getUint8(SOUND_AT.ball);
  return (
    data.getUint16(SOUND_AT.sanity, true) === 0 &&
    text(SOUND_AT.nickname) &&
    text(SOUND_AT.trainer) &&
    LANGUAGES.includes(data.getUint8(SOUND_AT.language)) &&
    ball >= 1 &&
    ball <= MAX_BALL &&
    mon.moves.length > 0
  );
}
