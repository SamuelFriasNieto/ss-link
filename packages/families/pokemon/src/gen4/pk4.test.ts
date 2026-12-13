import { describe, expect, test } from 'vitest';
import { decodePartyPk4, encodePartyPk4, PK4_PARTY_SIZE, type PartyMon, type StatSet } from './pk4';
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
  shiny: false,
  female: false,
  item: 249,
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

  /** Un PK4 en claro con PID 0, de esa especie, con el byte 0x40 y los ids del entrenador (bloque A, 0x0C y 0x0E). */
  function plainWith({ flags = 0, tid = 0, sid = 0, pid = 0 }: { flags?: number; tid?: number; sid?: number; pid?: number }) {
    const plain = new Uint8Array(PK4_PARTY_SIZE);
    const dv = new DataView(plain.buffer);
    dv.setUint32(0x00, pid, true);
    dv.setUint16(0x08, 25, true); // Pikachu
    dv.setUint16(0x0c, tid, true);
    dv.setUint16(0x0e, sid, true);
    dv.setUint8(0x40, flags);
    dv.setUint16(0x48, 0xffff, true);
    dv.setUint16(0x90, 50, true);
    return plain;
  }

  test('el objeto que lleva está en 0x0A (bloque A); 0 es ninguno', () => {
    const plain = plainWith({});
    expect(decodePartyPk4(encryptPid0(plain))?.item).toBe(0);
    new DataView(plain.buffer).setUint16(0x0a, 234, true);
    expect(decodePartyPk4(encryptPid0(plain))?.item).toBe(234);
  });

  test('hembra es el bit 1 del byte 0x40', () => {
    expect(decodePartyPk4(encryptPid0(plainWith({ flags: 0b010 })))?.female).toBe(true);
    expect(decodePartyPk4(encryptPid0(plainWith({ flags: 0b101 })))?.female).toBe(false);
  });

  // Variocolor en Gen 4: ID ^ ID secreto ^ las dos mitades del PID < 8. Con PID 0, ID ^ ID secreto < 8.
  test.each([
    [0x1234, 0x1234, true],
    [0x1234, 0x1233, true],
    [0x1234, 0x123c, false],
    [54321, 0, false],
  ])('variocolor con ID %s e ID secreto %s: %s', (tid, sid, shiny) => {
    expect(decodePartyPk4(encryptPid0(plainWith({ tid, sid })))?.shiny).toBe(shiny);
  });

  test.each([
    [false, false],
    [true, false],
    [false, true],
    [true, true],
  ])('variocolor (%s) y hembra (%s) sobreviven a codificar y descodificar', (shiny, female) => {
    for (const pid of [0, 0xdeadbeef]) {
      const mon = { ...cyndaquil(pid), shiny, female };
      expect(decodePartyPk4(encodePartyPk4(mon))).toEqual(mon);
    }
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
    const plain = plainWith({});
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
