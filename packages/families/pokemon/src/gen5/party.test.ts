import { MemoryView } from '@ss-link/core';
import { describe, expect, test } from 'vitest';
import { encodePartyPk4 } from '../gen4/pk4';
import type { PartyMon } from '../mon';
import { crypt } from '../pk45';
import { partyMon } from '../testing';
import { findParties5, readParty5 } from './party';
import { encodePartyPk5, PK5_PARTY_SIZE } from './pk5';

const BASE = 0x02000000;
const AT = 0x02001000;
const OFF = AT - BASE;
const tepig = partyMon({ generation: 5, pid: 0x1111, species: 498, nickname: 'Tepig', level: 5, hp: 18, maxHp: 21, nature: 2 });
const patrat = partyMon({ generation: 5, pid: 0x2222, species: 504, nickname: 'Patrat', level: 3, hp: 12, maxHp: 12, nature: 7 });

function ram({ mons = [tepig, patrat], half = false, count }: { mons?: PartyMon[]; half?: boolean; count?: number } = {}): MemoryView {
  const buf = new Uint8Array(0x10000);
  const dv = new DataView(buf.buffer);
  dv.setUint32(OFF, 6, true);
  dv.setUint32(OFF + 4, count ?? mons.length, true);
  mons.forEach((m, i) => buf.set(encodePartyPk5(m), OFF + 8 + i * PK5_PARTY_SIZE));
  if (half) buf[OFF + 8 + PK5_PARTY_SIZE + 0x20] ^= 0xff;
  return new MemoryView({ name: 'main', base: BASE, size: buf.length }, buf);
}

describe('readParty5', () => {
  test('lee la cantidad en +4 y los Pokémon desde +8, de 220 en 220', () => {
    expect(readParty5(ram(), AT)).toEqual([tepig, patrat]);
  });

  test('omite el que está a medio descifrar, o lo deja como estaba en la lectura anterior', () => {
    expect(readParty5(ram({ half: true }), AT)).toEqual([tepig]);
    expect(readParty5(ram({ half: true }), AT, [patrat, tepig])).toEqual([tepig, patrat]);
  });

  test('recompone el que está a medio cifrar, sin haberlo visto antes', () => {
    const view = ram();
    const raw = view.raw.subarray(OFF + 8 + PK5_PARTY_SIZE, OFF + 8 + 2 * PK5_PARTY_SIZE);
    const plain = raw.slice();
    crypt(plain, 0x08, 0x88, new DataView(plain.buffer).getUint16(6, true));
    raw.set(plain.subarray(0x40, 0x88), 0x40);
    expect(readParty5(view, AT)).toEqual([tepig, patrat]);
  });

  test.each([0, 7])('una cantidad de %i no es un equipo', (count) => {
    expect(readParty5(ram({ count }), AT)).toBeNull();
  });
});

describe('findParties5', () => {
  test('encuentra el equipo', () => {
    expect(findParties5(ram())).toEqual([AT]);
    expect(findParties5(ram({ mons: [tepig] }))).toEqual([AT]);
  });

  test('no propone uno a medio descifrar ni una cabecera sin Pokémon', () => {
    expect(findParties5(ram({ half: true }))).toEqual([]);
    expect(findParties5(ram({ mons: [], count: 2 }))).toEqual([]);
  });

  test('un equipo de la 4.ª generación con dos Pokémon no lo es', () => {
    const view = ram({ mons: [], count: 2 });
    const mon = partyMon({ pid: 1, species: 152, nickname: 'A', level: 5, hp: 1, maxHp: 1 });
    view.raw.set(encodePartyPk4(mon), OFF + 8);
    view.raw.set(encodePartyPk4(mon), OFF + 8 + 236);
    expect(findParties5(view)).toEqual([]);
  });
});
