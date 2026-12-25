import { describe, expect, test } from 'vitest';
import type { PartyMon, StatSet } from '../mon';
import { decodePartyPk4, encodePartyPk4, isHealthy, maxPp, monCare, monOrigin, PK4_PARTY_SIZE } from './pk4';
import { partyMon } from '../testing';

const flat = (n: number): StatSet => ({ hp: n, atk: n, def: n, spa: n, spd: n, spe: n });

const cyndaquil = (pid: number): PartyMon => ({
  pid,
  species: 155,
  nickname: 'Cyndaquil',
  level: 5,
  hp: 18,
  maxHp: 20,
  egg: false,
  form: 2,
  nature: (pid >>> 0) % 25,
  stats: { hp: 20, atk: 11, def: 9, spa: 12, spd: 10, spe: 13 },
  ivs: { hp: 31, atk: 0, def: 15, spa: 30, spd: 1, spe: 7 },
  evs: { hp: 4, atk: 252, def: 0, spa: 1, spd: 255, spe: 128 },
  ability: 0,
  item: 249,
  moves: [{ id: 52, pp: 25 }, { id: 43, pp: 30 }],
});

/**
 * Cifra un PK4 en claro con PID 0 (orden de bloques ABCD, sin barajar). Es una copia independiente del algoritmo,
 * para comprobar los offsets sin fiarse de `encodePartyPk4`.
 */
function encryptPid0(plain: Uint8Array): Uint8Array {
  const buf = plain.slice();
  const dv = new DataView(buf.buffer);
  let sum = 0;
  for (let i = 0x08; i < 0x88; i += 2) sum = (sum + dv.getUint16(i, true)) & 0xffff;
  dv.setUint16(0x06, sum, true);
  const xor = (start: number, end: number, seed: number) => {
    let s = seed;
    for (let i = start; i < end; i += 2) {
      s = (Math.imul(s, 0x41c64e6d) + 0x6073) >>> 0;
      dv.setUint16(i, dv.getUint16(i, true) ^ (s >>> 16), true);
    }
  };
  xor(0x08, 0x88, sum);
  xor(0x88, PK4_PARTY_SIZE, 0);
  return buf;
}

describe('PK4 de equipo', () => {
  test.each([0, 0x2000, 0x5e000, 0xdeadbeef])('ida y vuelta con PID %s', (pid) => {
    const mon = cyndaquil(pid);
    const raw = encodePartyPk4(mon);
    expect(raw.length).toBe(PK4_PARTY_SIZE);
    expect(decodePartyPk4(raw)).toEqual(mon);
  });

  test('lee EVs, IVs, estadísticas, naturaleza y huevo en sus offsets de Gen 4', () => {
    const plain = new Uint8Array(PK4_PARTY_SIZE);
    const dv = new DataView(plain.buffer);
    dv.setUint16(0x08, 158, true); // Totodile
    // EVs en el bloque A: PS, Ataque, Defensa, Velocidad, At. Esp., Def. Esp.
    [10, 20, 30, 40, 50, 60].forEach((ev, i) => dv.setUint8(0x18 + i, ev));
    dv.setUint8(0x15, 65); // habilidad (Espesura)
    // IVs en el bloque B: 5 bits cada uno en el mismo orden; bit 30, huevo.
    const ivs = [1, 2, 3, 4, 5, 6];
    dv.setUint32(0x38, (ivs.reduce((acc, iv, i) => acc | (iv << (i * 5)), 0) | (1 << 30)) >>> 0, true);
    dv.setUint16(0x48, 0xffff, true); // mote vacío
    dv.setUint8(0x8c, 50);
    // Zona de combate: PS, PS máx., Ataque, Defensa, Velocidad, At. Esp., Def. Esp.
    [100, 120, 101, 102, 103, 104, 105].forEach((v, i) => dv.setUint16(0x8e + i * 2, v, true));

    expect(decodePartyPk4(encryptPid0(plain))).toMatchObject({
      species: 158,
      level: 50,
      hp: 100,
      maxHp: 120,
      egg: true,
      ability: 65,
      nature: 0,
      evs: { hp: 10, atk: 20, def: 30, spe: 40, spa: 50, spd: 60 },
      ivs: { hp: 1, atk: 2, def: 3, spe: 4, spa: 5, spd: 6 },
      stats: { hp: 120, atk: 101, def: 102, spe: 103, spa: 104, spd: 105 },
    });
  });

  test('lee la forma de los bits 3-7 del byte 0x40, sin confundirla con el sexo', () => {
    const plain = new Uint8Array(PK4_PARTY_SIZE);
    const dv = new DataView(plain.buffer);
    dv.setUint16(0x08, 386, true); // Deoxys
    dv.setUint8(0x40, (3 << 3) | 0b111); // forma Velocidad, encuentro fatídico, hembra y sin sexo a la vez
    dv.setUint16(0x48, 0xffff, true);
    dv.setUint16(0x90, 50, true);
    expect(decodePartyPk4(encryptPid0(plain))?.form).toBe(3);
  });

  /** Un PK4 en claro con PID 0. */
  function plainMon() {
    const plain = new Uint8Array(PK4_PARTY_SIZE);
    const dv = new DataView(plain.buffer);
    dv.setUint16(0x08, 25, true); // Pikachu
    dv.setUint16(0x48, 0xffff, true);
    dv.setUint16(0x90, 50, true);
    return plain;
  }

  test('el objeto que lleva está en 0x0A (bloque A); 0 es ninguno', () => {
    const plain = plainMon();
    expect(decodePartyPk4(encryptPid0(plain))?.item).toBe(0);
    new DataView(plain.buffer).setUint16(0x0a, 234, true);
    expect(decodePartyPk4(encryptPid0(plain))?.item).toBe(234);
  });

  test('la naturaleza es el PID módulo 25, también con PID por encima de 2^31', () => {
    expect(decodePartyPk4(encodePartyPk4(cyndaquil(0xdeadbeef)))?.nature).toBe(0xdeadbeef % 25);
  });

  test('los datos quedan cifrados (la especie no aparece en claro)', () => {
    const raw = encodePartyPk4({ ...cyndaquil(0x12345678), stats: flat(1), ivs: flat(0), evs: flat(0) });
    expect(new DataView(raw.buffer).getUint16(0x08, true)).not.toBe(155);
  });

  test('suma de comprobación incorrecta devuelve null', () => {
    const bad = encodePartyPk4(cyndaquil(1));
    bad[0x10] ^= 0xff;
    expect(decodePartyPk4(bad)).toBeNull();
  });

  // El juego descifra en el sitio, y empieza por la zona de combate, que no tiene suma de comprobación: a medias, el
  // Pokémon parecía bueno con un nivel y unos PS de basura (comprobado con el juego real, con seis en el equipo: 1 de cada 12 fotogramas).
  test.each([2, 4, 8, 100])('con los %i primeros bytes de la zona de combate ya descifrados por el juego, devuelve null', (done) => {
    const raw = encodePartyPk4(cyndaquil(0xdeadbeef));
    const dv = new DataView(raw.buffer);
    let s = 0xdeadbeef;
    for (let i = 0x88; i < 0x88 + done; i += 2) {
      s = (Math.imul(s, 0x41c64e6d) + 0x6073) >>> 0;
      dv.setUint16(i, dv.getUint16(i, true) ^ (s >>> 16), true);
    }
    expect(decodePartyPk4(raw)).toBeNull();
  });

  test.each([0, 0b111, 0x80, 0xf88])('con cualquier estado del juego (%i: dormido, intoxicado…) se lee', (status) => {
    const plain = plainMon();
    new DataView(plain.buffer).setUint32(0x88, status, true);
    expect(decodePartyPk4(encryptPid0(plain))).not.toBeNull();
  });

  test('ranura vacía (todo ceros) devuelve null', () => {
    expect(decodePartyPk4(new Uint8Array(PK4_PARTY_SIZE))).toBeNull();
  });

  test('tamaño incorrecto devuelve null', () => {
    expect(decodePartyPk4(new Uint8Array(10))).toBeNull();
  });
});

test('la habilidad es el byte 0x15 del PK4 (bloque A) y sobrevive a codificar y descodificar', () => {
  const mon = partyMon({ pid: 0x1641a4af, species: 152, nickname: 'CHIKORITA', level: 5, hp: 20, maxHp: 20, ability: 65 });
  expect(decodePartyPk4(encodePartyPk4(mon))?.ability).toBe(65);
});

test('de dónde es y qué movimientos tiene', () => {
  const plain = new Uint8Array(PK4_PARTY_SIZE);
  const dv = new DataView(plain.buffer);
  dv.setUint16(0x08, 152, true);
  dv.setUint32(0x0c, 0x89abcdef, true);
  dv.setUint32(0x10, 1348, true);
  dv.setUint8(0x17, 7);
  [33, 45, 75, 0].forEach((m, i) => dv.setUint16(0x28 + i * 2, m, true));
  dv.setUint16(0x90, 20, true);
  expect(monOrigin(encryptPid0(plain))).toEqual({ trainerId: 0x89abcdef, exp: 1348, language: 7, moves: [33, 45, 75, 0] });
  expect(monOrigin(new Uint8Array(PK4_PARTY_SIZE).fill(3))).toBeNull();
});

test('lo que cura un Centro Pokémon: PS, estado y, de cada movimiento, sus PP y sus Más PP', () => {
  const plain = new Uint8Array(PK4_PARTY_SIZE);
  const dv = new DataView(plain.buffer);
  dv.setUint16(0x08, 152, true);
  [33, 0, 75, 22].forEach((m, i) => dv.setUint16(0x28 + i * 2, m, true));
  [35, 0, 4, 9].forEach((pp, i) => dv.setUint8(0x30 + i, pp));
  [0, 0, 3, 1].forEach((ups, i) => dv.setUint8(0x34 + i, ups));
  dv.setUint32(0x88, 8, true); // envenenado
  dv.setUint16(0x8e, 7, true);
  dv.setUint16(0x90, 20, true);
  expect(monCare(encryptPid0(plain))).toEqual({
    egg: false,
    hp: 7,
    maxHp: 20,
    status: 8,
    moves: [
      { id: 33, pp: 35, ppUps: 0 },
      { id: 75, pp: 4, ppUps: 3 },
      { id: 22, pp: 9, ppUps: 1 },
    ],
  });
  expect(monCare(new Uint8Array(PK4_PARTY_SIZE).fill(3))).toBeNull();
});

test('los PP máximos: cada Más PP suma un quinto de los base, sin decimales', () => {
  expect([0, 1, 2, 3].map((ups) => maxPp(35, ups))).toEqual([35, 42, 49, 56]);
  expect([0, 1, 2, 3].map((ups) => maxPp(5, ups))).toEqual([5, 6, 7, 8]);
  expect(maxPp(1, 3)).toBe(1);
});

describe('en plena forma: nada que curar', () => {
  const fine = { egg: false, hp: 20, maxHp: 20, status: 0, moves: [{ id: 33, pp: 35, ppUps: 0 }, { id: 75, pp: 35, ppUps: 2 }] };
  const base = (id: number) => ({ 33: 35, 75: 25 })[id] ?? null;
  test('con todos los PS, sin estado y con los PP al máximo', () => expect(isHealthy(fine, base)).toBe(true));
  test('sin todos los PS, no', () => expect(isHealthy({ ...fine, hp: 19 }, base)).toBe(false));
  test('envenenado, no', () => expect(isHealthy({ ...fine, status: 8 }, base)).toBe(false));
  test('con un PP gastado, no', () => expect(isHealthy({ ...fine, moves: [fine.moves[0], { id: 75, pp: 34, ppUps: 2 }] }, base)).toBe(false));
  test('si no se saben los PP de un movimiento, no se puede decir que sí', () => expect(isHealthy(fine, () => null)).toBe(false));
  test('un huevo no se cura: siempre lo está', () => expect(isHealthy({ ...fine, egg: true, hp: 0 }, () => null)).toBe(true));
});

test('un huevo se dice', () => {
  const plain = new Uint8Array(PK4_PARTY_SIZE);
  const dv = new DataView(plain.buffer);
  dv.setUint16(0x08, 152, true);
  dv.setUint32(0x38, 1 << 30, true);
  dv.setUint16(0x90, 20, true);
  expect(monCare(encryptPid0(plain))?.egg).toBe(true);
});

test('los movimientos y sus PP están al principio del bloque B (0x28 y 0x30), sin los huecos vacíos', () => {
  const plain = new Uint8Array(PK4_PARTY_SIZE);
  const dv = new DataView(plain.buffer);
  dv.setUint16(0x08, 152, true);
  [33, 0, 75, 22].forEach((m, i) => dv.setUint16(0x28 + i * 2, m, true));
  [35, 0, 25, 9].forEach((pp, i) => dv.setUint8(0x30 + i, pp));
  dv.setUint16(0x90, 20, true);
  expect(decodePartyPk4(encryptPid0(plain))?.moves).toEqual([
    { id: 33, pp: 35 },
    { id: 75, pp: 25 },
    { id: 22, pp: 9 },
  ]);
});

test('los movimientos sobreviven a codificar y descodificar', () => {
  const moves = [{ id: 33, pp: 35 }, { id: 45, pp: 40 }];
  const mon = partyMon({ pid: 0x1641a4af, species: 152, nickname: 'CHIKORITA', level: 5, hp: 20, maxHp: 20, moves });
  expect(decodePartyPk4(encodePartyPk4(mon))?.moves).toEqual(moves);
});

test('sin movimientos, la lista está vacía', () => {
  const mon = partyMon({ pid: 7, species: 152, nickname: 'CHIKORITA', level: 5, hp: 20, maxHp: 20 });
  expect(decodePartyPk4(encodePartyPk4(mon))?.moves).toEqual([]);
});
