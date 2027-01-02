import { decodePartyPk3, editPk3, encodePartyPk3, PK3 } from '@ss-link/family-pokemon';
import { partyMon } from '@ss-link/family-pokemon/testing';
import { expect, test } from 'vitest';
import { isShiny3, ownedBy } from './catch';

const [HOST, FRIEND] = [0x1234_5678, 0x9abc_0def];
const caught = (pid: number, species = 263) =>
  editPk3(encodePartyPk3(partyMon({ pid, species, nickname: 'ZIGZAGOON', level: 5, hp: 20, maxHp: 20 })), (plain) =>
    plain.setUint32(PK3.trainerId, HOST, true),
  )!;
const ownerOf = (raw: Uint8Array) => new DataView(raw.buffer, raw.byteOffset).getUint32(PK3.trainerId, true);
const friend = { id: FRIEND, language: 7 };
/** Uno que brilla para el retado. */
const SHINY = (((0x1234 ^ 0x5678 ^ 0x4321 ^ 3) << 16) | 0x4321) >>> 0;

test('pasa a ser de quien lo ha capturado, con su idioma, y sigue siendo el mismo', () => {
  const mine = ownedBy(caught(0x1111_2222), friend);
  expect([ownerOf(mine), mine[PK3.language]]).toEqual([FRIEND, 7]);
  expect(decodePartyPk3(mine)).toEqual(decodePartyPk3(caught(0x1111_2222)));
});
test('si brillaba, brilla también para él, con la misma naturaleza, sexo, habilidad y forma', () => {
  for (const species of [263, 201]) {
    const [was, is] = [caught(SHINY, species), ownedBy(caught(SHINY, species), friend)].map((raw) => decodePartyPk3(raw)!);
    expect([isShiny3(was.pid, HOST), isShiny3(was.pid, FRIEND), isShiny3(is.pid, FRIEND)]).toEqual([true, false, true]);
    expect({ ...is, pid: 0 }).toEqual({ ...was, pid: 0 });
    expect(is.pid & 0xff).toBe(was.pid & 0xff);
  }
});
