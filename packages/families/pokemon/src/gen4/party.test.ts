import { describe, expect, test } from 'vitest';
import { MemoryView } from '@ss-link/core';
import { findParties, readParty } from './party';
import { encodePartyPk4, PK4_PARTY_SIZE } from './pk4';
const RAM_BASE = 0x02000000;
const region = (size: number) => ({ name: 'main', base: RAM_BASE, size });

const PARTY_AT = 0x02001000;

function ramWithParty(opts: { corruptSecond?: boolean; headerOnly?: boolean } = {}): MemoryView {
  const buf = new Uint8Array(0x10000);
  const dv = new DataView(buf.buffer);
  const off = PARTY_AT - RAM_BASE;
  dv.setUint32(off, 6, true);
  dv.setUint32(off + 4, 2, true);
  if (!opts.headerOnly) {
    buf.set(encodePartyPk4({ pid: 0x1111, species: 155, nickname: 'Fuego', level: 5, hp: 18, maxHp: 20 }), off + 8);
    const second = encodePartyPk4({ pid: 0x2222, species: 16, nickname: 'Pidgey', level: 3, hp: 12, maxHp: 12 });
    if (opts.corruptSecond) second[0x20] ^= 0xff;
    buf.set(second, off + 8 + PK4_PARTY_SIZE);
  }
  return new MemoryView(region(buf.length), buf);
}

describe('readParty', () => {
  test('lee los Pokémon del equipo', () => {
    expect(readParty(ramWithParty(), PARTY_AT)!.map((m) => m.species)).toEqual([155, 16]);
  });

  test('omite el Pokémon que no se descifra', () => {
    expect(readParty(ramWithParty({ corruptSecond: true }), PARTY_AT)!.map((m) => m.species)).toEqual([155]);
  });

  test('cabecera inválida devuelve null', () => {
    expect(readParty(ramWithParty(), PARTY_AT + 4)).toBeNull();
  });
});

describe('findParties', () => {
  test('encuentra el equipo', () => {
    expect(findParties(ramWithParty())).toEqual([PARTY_AT]);
  });

  test('no propone un equipo con Pokémon corruptos (cantidad ≠ válidos)', () => {
    expect(findParties(ramWithParty({ corruptSecond: true }))).toEqual([]);
  });

  test('una cabecera sin Pokémon detrás no cuenta', () => {
    expect(findParties(ramWithParty({ headerOnly: true }))).toEqual([]);
  });

  test('RAM a cero', () => {
    expect(findParties(new MemoryView(region(0x10000), new Uint8Array(0x10000)))).toEqual([]);
  });
});
