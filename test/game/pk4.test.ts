import { describe, expect, test } from 'vitest';
import { decodePartyPk4, encodePartyPk4, PK4_PARTY_SIZE } from '../../src/game/pk4';

describe('PK4 de equipo', () => {
  test.each([0, 0x2000, 0x5e000, 0xdeadbeef])('ida y vuelta con PID %s', (pid) => {
    const mon = { pid, species: 155, nickname: 'Cyndaquil', level: 5, hp: 18, maxHp: 20 };
    const raw = encodePartyPk4(mon);
    expect(raw.length).toBe(PK4_PARTY_SIZE);
    expect(decodePartyPk4(raw)).toEqual(mon);
  });

  test('los datos quedan cifrados (la especie no aparece en claro)', () => {
    const raw = encodePartyPk4({ pid: 0x12345678, species: 155, nickname: 'A', level: 5, hp: 1, maxHp: 1 });
    expect(new DataView(raw.buffer).getUint16(0x08, true)).not.toBe(155);
  });

  test('suma de comprobación incorrecta devuelve null', () => {
    const bad = encodePartyPk4({ pid: 1, species: 155, nickname: 'X', level: 5, hp: 1, maxHp: 1 });
    bad[0x10] ^= 0xff;
    expect(decodePartyPk4(bad)).toBeNull();
  });

  test('ranura vacía (todo ceros) devuelve null', () => {
    expect(decodePartyPk4(new Uint8Array(PK4_PARTY_SIZE))).toBeNull();
  });

  test('tamaño incorrecto devuelve null', () => {
    expect(decodePartyPk4(new Uint8Array(10))).toBeNull();
  });
});
