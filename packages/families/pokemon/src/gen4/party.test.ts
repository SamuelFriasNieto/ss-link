import { describe, expect, test } from 'vitest';
import { MemoryView } from '@ss-link/core';
import { findParties, readParty } from './party';
import { emptyPartyPk4, encodePartyPk4, PK4_PARTY_SIZE } from './pk4';
import { partyMon } from '../testing';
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
    buf.set(encodePartyPk4(partyMon({ pid: 0x1111, species: 155, nickname: 'Fuego', level: 5, hp: 18, maxHp: 20 })), off + 8);
    const second = encodePartyPk4(partyMon({ pid: 0x2222, species: 16, nickname: 'Pidgey', level: 3, hp: 12, maxHp: 12 }));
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

  // El juego descifra un Pokémon en su sitio, lo usa y lo vuelve a cifrar. Con seis en el equipo, en torno al 40 % de
  // los fotogramas acaba con uno a medias: sin esto, desaparecería del panel un momento sí y otro no.
  describe('un Pokémon que el juego tiene a medio descifrar', () => {
    const half = ramWithParty({ corruptSecond: true });

    test('es el de la última lectura, si su PID (que no va cifrado) es el mismo', () => {
      const before = readParty(ramWithParty(), PARTY_AT)!;
      expect(readParty(half, PARTY_AT, before)).toEqual(before);
      expect(readParty(half, PARTY_AT, [...before].reverse())).toEqual(before); // aunque los hayan cambiado de orden
    });

    test('si no se conoce, se omite', () => {
      const other = [partyMon({ pid: 0x3333, species: 25, nickname: 'PIKACHU', level: 5, hp: 20, maxHp: 20 })];
      expect(readParty(half, PARTY_AT, other)!.map((m) => m.species)).toEqual([155]);
    });

    test('uno que el juego da por roto («Huevo malo») se omite aunque se conociera', () => {
      const before = readParty(ramWithParty(), PARTY_AT)!;
      const bad = ramWithParty({ corruptSecond: true });
      bad.raw[PARTY_AT - RAM_BASE + 8 + PK4_PARTY_SIZE + 4] |= 0b100;
      expect(readParty(bad, PARTY_AT, before)!.map((m) => m.species)).toEqual([155]);
    });
  });

  // En un combate de dos entrenadores de un lado, el juego crea el equipo de combate del segundo con capacidad 3 (#238).
  test('con capacidad menor que 6: solo si se pide, y sin pasar de ella', () => {
    const view = ramWithParty();
    new DataView(view.raw.buffer).setUint32(PARTY_AT - RAM_BASE, 3, true);
    expect(readParty(view, PARTY_AT)).toBeNull();
    expect(readParty(view, PARTY_AT, [], { anyCapacity: true })!.map((m) => m.species)).toEqual([155, 16]);
    new DataView(view.raw.buffer).setUint32(PARTY_AT - RAM_BASE, 1, true);
    expect(readParty(view, PARTY_AT, [], { anyCapacity: true })).toBeNull();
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

  /** El equipo de una partida recién empezada: ninguno de los 6 huecos tiene Pokémon. */
  function emptyParty(slots = 6) {
    const view = new MemoryView(region(0x10000), new Uint8Array(0x10000));
    const off = PARTY_AT - RAM_BASE;
    new DataView(view.raw.buffer).setUint32(off, 6, true);
    for (let i = 0; i < slots; i++) view.raw.set(emptyPartyPk4(), off + 8 + i * PK4_PARTY_SIZE);
    return view;
  }

  test('un hueco vacío no son ceros, sino un Pokémon vacío cifrado (bytes de SoulSilver España)', () => {
    const real = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0x7e, 0xe9, 0x71, 0x52, 0xb0, 0x31, 0x42, 0x8e, 0xcc, 0xe2];
    expect([...emptyPartyPk4().subarray(0, 20)]).toEqual(real);
    expect([...emptyPartyPk4().subarray(0x88, 0x88 + 12)]).toEqual(real.slice(8)); // los datos de combate se cifran aparte
    expect(emptyPartyPk4()).toHaveLength(PK4_PARTY_SIZE);
  });

  test('un equipo vacío solo se encuentra si se pide', () => {
    expect(findParties(emptyParty())).toEqual([]);
    expect(findParties(emptyParty(), { orEmpty: true })).toEqual([PARTY_AT]);
    expect(findParties(ramWithParty(), { orEmpty: true })).toEqual([PARTY_AT]);
  });

  test('para dar por bueno un equipo vacío, los 6 huecos tienen que estarlo', () => {
    expect(findParties(emptyParty(5), { orEmpty: true })).toEqual([]);
    expect(findParties(emptyParty(0), { orEmpty: true })).toEqual([]);
  });

  test('RAM a cero', () => {
    expect(findParties(new MemoryView(region(0x10000), new Uint8Array(0x10000)))).toEqual([]);
  });
});
