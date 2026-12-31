import { describe, expect, test } from 'vitest';
import { encodePartyPk4 } from '../gen4/pk4';
import { crypt, shuffle } from '../pk45';
import { partyMon } from '../testing';
import { decodePartyPk5, editPartyPk5, encodePartyPk5, MON_AT, monCare5, PK5_PARTY_SIZE } from './pk5';

const snivy = partyMon({
  generation: 5,
  pid: 0xdeadbeef,
  species: 495,
  nickname: 'Snivy ñÉ♂',
  level: 5,
  hp: 18,
  maxHp: 20,
  nature: 3, // el PID módulo 25 es otra
  ability: 65,
  item: 571,
  form: 2,
  ivs: { hp: 1, atk: 2, def: 3, spa: 4, spd: 5, spe: 31 },
  evs: { hp: 6, atk: 7, def: 8, spa: 9, spd: 10, spe: 252 },
  stats: { hp: 20, atk: 11, def: 12, spa: 13, spd: 14, spe: 15 },
  moves: [
    { id: 33, pp: 35 },
    { id: 559, pp: 5 },
  ],
});

/** El Pokémon con sus datos descifrados, para mirar o cambiar bytes por su sitio en el formato. */
function plain(raw: Uint8Array): DataView {
  const buf = raw.slice();
  const dv = new DataView(buf.buffer);
  crypt(buf, 0x08, 0x88, dv.getUint16(6, true));
  shuffle(buf, dv.getUint32(0, true), true);
  return dv;
}

describe('PK5', () => {
  test('ocupa 220 bytes y vuelve igual', () => {
    const raw = encodePartyPk5(snivy);
    expect(raw).toHaveLength(PK5_PARTY_SIZE);
    expect(PK5_PARTY_SIZE).toBe(220);
    expect(decodePartyPk5(raw)).toEqual(snivy);
  });

  test('la naturaleza va en su byte (0x41) y no sale del PID', () => {
    expect(plain(encodePartyPk5(snivy)).getUint8(0x41)).toBe(3);
    expect(0xdeadbeef % 25).not.toBe(3);
  });

  test('una naturaleza que no existe no es un Pokémon', () => {
    expect(decodePartyPk5(encodePartyPk5({ ...snivy, nature: 25 }))).toBeNull();
  });

  test('la habilidad oculta es el bit 0 de 0x42, y solo se dice si lo es', () => {
    const raw = encodePartyPk5({ ...snivy, hiddenAbility: true });
    expect(plain(raw).getUint8(0x42)).toBe(1);
    expect(decodePartyPk5(raw)).toEqual({ ...snivy, hiddenAbility: true });
    expect(decodePartyPk5(encodePartyPk5(snivy))).not.toHaveProperty('hiddenAbility');
  });

  test('el mote va en UTF-16, terminado en 0xFFFF', () => {
    const dv = plain(encodePartyPk5(snivy));
    expect([0, 1, 9].map((i) => dv.getUint16(0x48 + i * 2, true))).toEqual(['S'.charCodeAt(0), 'n'.charCodeAt(0), 0xffff]);
  });

  test('un mote de más de 10 letras se corta', () => {
    expect(decodePartyPk5(encodePartyPk5({ ...snivy, nickname: 'ABCDEFGHIJKLM' }))?.nickname).toBe('ABCDEFGHIJ');
  });

  test('un huevo', () => {
    expect(decodePartyPk5(encodePartyPk5({ ...snivy, egg: true }))?.egg).toBe(true);
  });

  test.each([1, 649])('la especie %i vale', (species) => {
    expect(decodePartyPk5(encodePartyPk5({ ...snivy, species }))?.species).toBe(species);
  });

  test.each([0, 650])('la especie %i no', (species) => {
    expect(decodePartyPk5(encodePartyPk5({ ...snivy, species }))).toBeNull();
  });

  describe('a medio descifrar, null', () => {
    test('los bloques', () => {
      const raw = encodePartyPk5(snivy);
      raw[0x20] ^= 0xff;
      expect(decodePartyPk5(raw)).toBeNull();
    });

    test('solo la zona de combate, que no tiene suma: se nota en el estado', () => {
      const raw = encodePartyPk5(snivy);
      crypt(raw, 0x88, PK5_PARTY_SIZE, snivy.pid);
      expect(decodePartyPk5(raw)).toBeNull();
    });
  });

  test('lo que cura un Centro Pokémon', () => {
    const raw = encodePartyPk5(snivy);
    crypt(raw, 0x88, PK5_PARTY_SIZE, snivy.pid);
    raw[0x88] = 8; // envenenado
    crypt(raw, 0x88, PK5_PARTY_SIZE, snivy.pid);
    expect(monCare5(raw)).toEqual({
      egg: false,
      hp: 18,
      maxHp: 20,
      status: 8,
      moves: [
        { id: 33, pp: 35, ppUps: 0 },
        { id: 559, pp: 5, ppUps: 0 },
      ],
    });
    expect(monCare5(new Uint8Array(PK5_PARTY_SIZE).fill(3))).toBeNull();
  });

  test('se puede cambiar un dato suelto, y los demás quedan como estaban', () => {
    const raw = encodePartyPk5(snivy);
    const before = raw.slice();
    expect(decodePartyPk5(editPartyPk5(raw, (data) => data.setUint16(MON_AT.hp, 3, true))!)).toEqual({ ...decodePartyPk5(raw), hp: 3 });
    expect(raw).toEqual(before);
    expect(editPartyPk5(raw, () => {})).toEqual(raw);
    expect(editPartyPk5(new Uint8Array(PK5_PARTY_SIZE).fill(3), () => {})).toBeNull();
  });

  test('un PK4 no lo es, por su tamaño', () => {
    expect(decodePartyPk5(encodePartyPk4(partyMon({ pid: 1, species: 152, nickname: 'A', level: 5, hp: 1, maxHp: 1 })))).toBeNull();
  });
});
