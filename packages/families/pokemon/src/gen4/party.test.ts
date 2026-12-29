import { describe, expect, test } from 'vitest';
import { MemoryView } from '@ss-link/core';
import { findParties, readParty } from './party';
import { emptyPartyPk4, encodePartyPk4, PK4_PARTY_SIZE } from './pk4';
import { crypt } from '../pk45';
import { partyMon } from '../testing';
const RAM_BASE = 0x02000000;
const region = (size: number) => ({ name: 'main', base: RAM_BASE, size });

const PARTY_AT = 0x02001000;

const PIDGEY = partyMon({ pid: 0x2222, species: 16, nickname: 'Pidgey', level: 3, hp: 12, maxHp: 12 });

function ramWithParty(opts: { corruptSecond?: boolean; headerOnly?: boolean; second?: typeof PIDGEY } = {}): MemoryView {
  const buf = new Uint8Array(0x10000);
  const dv = new DataView(buf.buffer);
  const off = PARTY_AT - RAM_BASE;
  dv.setUint32(off, 6, true);
  dv.setUint32(off + 4, 2, true);
  if (!opts.headerOnly) {
    buf.set(encodePartyPk4(partyMon({ pid: 0x1111, species: 155, nickname: 'Fuego', level: 5, hp: 18, maxHp: 20 })), off + 8);
    const second = encodePartyPk4(opts.second ?? PIDGEY);
    if (opts.corruptSecond) second[0x20] ^= 0xff;
    buf.set(second, off + 8 + PK4_PARTY_SIZE);
  }
  return new MemoryView(region(buf.length), buf);
}

const SECOND = PARTY_AT - RAM_BASE + 8 + PK4_PARTY_SIZE;
/** El segundo del equipo, con esos trozos de sus bytes ya descifrados: el juego lo hace en su sitio, primero la zona de combate y luego los bloques, y lo cierra en el mismo orden. */
function ramOpening(open: [from: number, to: number][], second = PIDGEY): MemoryView {
  const view = ramWithParty({ second });
  const raw = view.raw.subarray(SECOND, SECOND + PK4_PARTY_SIZE);
  const plain = raw.slice();
  const dv = new DataView(plain.buffer);
  crypt(plain, 0x08, 0x88, dv.getUint16(6, true));
  crypt(plain, 0x88, PK4_PARTY_SIZE, dv.getUint32(0, true));
  for (const [from, to] of open) raw.set(plain.subarray(from, to), from);
  return view;
}

describe('readParty', () => {
  test('lee los Pokémon del equipo', () => {
    expect(readParty(ramWithParty(), PARTY_AT)!.map((m) => m.species)).toEqual([155, 16]);
  });

  test('omite el Pokémon que no se descifra', () => {
    expect(readParty(ramWithParty({ corruptSecond: true }), PARTY_AT)!.map((m) => m.species)).toEqual([155]);
  });

  // El juego descifra un Pokémon en su sitio, lo usa y lo vuelve a cifrar. Con seis en el equipo, la mitad de
  // los fotogramas acaba con uno a medias: sin esto, desaparecería del panel un momento sí y otro no.
  describe('un Pokémon que el juego tiene a medio descifrar', () => {
    const half = ramWithParty({ corruptSecond: true });

    test('es el de la última lectura, si su PID (que no va cifrado) es el mismo', () => {
      const before = readParty(ramWithParty(), PARTY_AT)!;
      expect(readParty(half, PARTY_AT, before)).toEqual(before);
      expect(readParty(half, PARTY_AT, [...before].reverse())).toEqual(before); // aunque los hayan cambiado de orden
    });

    // Con seis en HeartGold, el juego acaba uno de cada dos fotogramas con uno a medias, siempre alternos: quien lee cada
    // seis puede caer siempre en el malo, y sin una lectura anterior faltaría hasta que cambiase el ritmo (#379).
    test.each<[string, [number, number][]]>([
      ['abriéndolo', [[0x88, PK4_PARTY_SIZE], [0x08, 0x30]]],
      ['abierto del todo', [[0x08, PK4_PARTY_SIZE]]],
      ['cerrándolo', [[0x30, 0x88]]],
      ['cerrándolo, en la última palabra', [[0x86, 0x88]]],
    ])('se recompone sin haberlo visto antes: %s', (_, open) => {
      expect(readParty(ramOpening(open), PARTY_AT)).toEqual(readParty(ramWithParty(), PARTY_AT));
    });

    test('recompuesto, vale lo de ahora y no lo de la lectura anterior', () => {
      const before = readParty(ramWithParty(), PARTY_AT)!.map((m) => ({ ...m, hp: 1 }));
      expect(readParty(ramOpening([[0x30, 0x88]]), PARTY_AT, before)![1].hp).toBe(12);
    });

    test('con la zona de combate a medias no se adivina: no tiene suma que lo compruebe', () => {
      expect(readParty(ramOpening([[0x08, 0x88], [0x8c, PK4_PARTY_SIZE]]), PARTY_AT)!.map((m) => m.species)).toEqual([155]);
    });

    test('si la suma cuadra con dos cortes distintos no se adivina', () => {
      // Buscado a propósito: con lo descifrado hasta 0x22, la suma también cuadra con el corte en 0x1a.
      const twoCuts = { ...PIDGEY, pid: 0x18222, nature: 0x18222 % 25, item: 14 };
      const open: [number, number][] = [[0x88, PK4_PARTY_SIZE], [0x08, 0x22]];
      expect(readParty(ramOpening(open, twoCuts), PARTY_AT)!.map((m) => m.species)).toEqual([155]);
      expect(readParty(ramOpening(open, { ...twoCuts, item: 15 }), PARTY_AT)!.map((m) => m.species)).toEqual([155, 16]); // con otra suma, sí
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
