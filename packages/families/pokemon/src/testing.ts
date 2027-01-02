// Ayudas para los tests de quien usa la familia. No es parte de la API de la app: importa `@ss-link/family-pokemon/testing`.
import { encodePartyPk5 } from './gen5/pk5';
import { encodeText5 } from './gen5/text5';
import type { PartyMon, StatSet } from './mon';
import { encodePartyPk4 } from './gen4/pk4';
import { encodeText4 } from './gen4/text4';
import { BLOCKS_END, BLOCKS_START, closeMon, crypt, OFF, shuffle } from './pk45';

const flat = (n: number): StatSet => ({ hp: n, atk: n, def: n, spa: n, spd: n, spe: n });

/**
 * Un Pokémon del equipo con lo que se le pase y, en lo demás, valores coherentes con un PK4 de Gen 4: no es huevo, la
 * naturaleza sale del PID, sin IVs ni EVs, sin objeto y sin movimientos. Así sobrevive igual a `encodePartyPk4` y `decodePartyPk4`, salvo si se le
 * pasa una `nature` que no es la del PID (en Gen 4 se descodifica siempre del PID).
 */
export function partyMon(m: Pick<PartyMon, 'pid' | 'species' | 'nickname' | 'level' | 'hp' | 'maxHp'> & Partial<PartyMon>): PartyMon {
  return {
    egg: false,
    form: 0,
    nature: (m.pid >>> 0) % 25,
    stats: { ...flat(10), hp: m.maxHp },
    ivs: flat(0),
    evs: flat(0),
    ability: 0,
    item: 0,
    moves: [],
    ...m,
  };
}

/** Lo que `encodePartyPk4` y `encodePartyPk5` dejan a cero, y cualquier otro cambio, con los datos ya descifrados. */
export interface RawChange {
  language?: number;
  trainerName?: string;
  ball?: number;
  edit?: (data: DataView) => void;
}

/** Un PK4 del equipo como los que deja el juego: con su idioma, su entrenador y su Ball. */
export const rawPk4 = (mon: PartyMon, change: RawChange = {}) => rawMon(encodePartyPk4(mon), change, encodeText4);
/** Y un PK5. */
export const rawPk5 = (mon: PartyMon, change: RawChange = {}) => rawMon(encodePartyPk5(mon), change, encodeText5);

function rawMon(raw: Uint8Array, { language = 7, trainerName = 'Lira', ball = 4, edit }: RawChange, encode: (text: string) => Uint16Array): Uint8Array {
  const data = new DataView(raw.buffer);
  const pid = data.getUint32(OFF.pid, true);
  crypt(raw, BLOCKS_START, BLOCKS_END, data.getUint16(OFF.checksum, true));
  crypt(raw, BLOCKS_END, raw.length, pid);
  shuffle(raw, pid, true);
  data.setUint8(OFF.language, language);
  encode(trainerName).forEach((c, i) => i < TRAINER_UNITS && data.setUint16(TRAINER_AT + i * 2, c, true));
  data.setUint8(BALL_AT, ball);
  edit?.(data);
  return closeMon(raw);
}
const [TRAINER_AT, TRAINER_UNITS, BALL_AT] = [0x68, 8, 0x83];

/** Un archivo de textos de la 5.ª generación, cifrado como lo hace el juego. */
export const encodeMessages5 = (texts: readonly string[]) => messagesFile(texts.map(encodeText5));

/** Uno de la 6.ª: lo mismo, con el fin de cada texto en un cero. */
export const encodeMessages6 = (texts: readonly string[]) =>
  messagesFile(texts.map((t) => Uint16Array.from([...Array.from({ length: t.length }, (_, i) => t.charCodeAt(i)), 0])));

function messagesFile(units: readonly Uint16Array[]): Uint8Array {
  const section = 16;
  let at = 4 + units.length * 8;
  const size = at + units.reduce((n, u) => n + u.length * 2, 0);
  const dv = new DataView(new ArrayBuffer(section + size));
  dv.setUint16(0, 1, true);
  dv.setUint16(2, units.length, true);
  dv.setUint32(4, size, true);
  dv.setUint32(12, section, true);
  dv.setUint32(section, size, true);
  units.forEach((u, i) => {
    dv.setUint32(section + 4 + i * 8, at, true);
    dv.setUint16(section + 8 + i * 8, u.length, true);
    let key = (0x7c89 + i * 0x2983) & 0xffff;
    u.forEach((c, j) => {
      dv.setUint16(section + at + j * 2, c ^ key, true);
      key = ((key << 3) | (key >>> 13)) & 0xffff;
    });
    at += u.length * 2;
  });
  return new Uint8Array(dv.buffer);
}

/**
 * Un Pokémon del equipo de la 6.ª generación (PK6, 260 bytes), cifrado como lo hace el juego. Las claves de 0x12000 a
 * 0x13fff eligen el orden BCDA, el único que hace; el PID elegiría ABCD. `plainBattle`: con la parte de combate sin cifrar,
 * como en las copias a medias.
 */
export function rawPk6({
  species = 653,
  key = 0x12001,
  plainBattle = false,
  item = 17,
  ability = 66,
  move = 52,
  sex = 0,
  egg = true,
  hp = 18,
  status = 0,
  pp = [33, 0, 20],
  ppUps = [0],
}: Partial<Record<'species' | 'key' | 'item' | 'ability' | 'move' | 'sex' | 'hp' | 'status', number>> & {
  plainBattle?: boolean;
  egg?: boolean;
  pp?: readonly number[];
  ppUps?: readonly number[];
} = {}): Uint8Array {
  if (key >>> 13 !== 9) throw new Error('Con esa clave el orden es otro');
  const buf = new Uint8Array(260);
  const dv = new DataView(buf.buffer);
  const put = (at: number, value: number) => dv.setUint16(at, value, true);
  dv.setUint32(0, key, true);
  put(8, species);
  put(10, item);
  buf.set([ability, 4], 0x14);
  dv.setUint32(0x18, 123, true);
  buf.set([14, 16 | (sex << 1), 1, 2, 3, 4, 5, 6], 0x1c);
  'Fénix'.split('').forEach((c, i) => put(0x40 + i * 2, c.charCodeAt(0)));
  put(0x5a, 10);
  put(0x5e, move);
  buf.set(pp, 0x62);
  buf.set(ppUps, 0x66);
  dv.setUint32(0x74, 31 | (7 << 15) | (egg ? 1 << 30 : 0), true);
  let sum = 0;
  for (let i = 8; i < 232; i += 2) sum += dv.getUint16(i, true);
  put(6, sum);
  const a = buf.slice(8, 64);
  buf.copyWithin(8, 64, 232);
  buf.set(a, 176);
  crypt(buf, 8, 232, key);
  dv.setUint32(0xe8, status, true);
  buf[0xec] = 5;
  [hp, 20, 10, 9, 13, 12, 10].forEach((v, i) => put(0xf0 + i * 2, v));
  if (!plainBattle) crypt(buf, 232, 260, key);
  return buf;
}
