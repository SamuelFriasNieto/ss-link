import { describe, expect, test } from 'vitest';
import { partyMon } from '../testing';
import { decodePartyPk3, editPk3, encodePartyPk3, monCare3, PK3, PK3_PARTY_SIZE } from './pk3';

const swampert = partyMon({
  pid: 0x12345678,
  species: 260,
  nickname: 'Ñandú',
  level: 50,
  hp: 120,
  maxHp: 160,
  item: 200,
  ability: 67,
  stats: { hp: 160, atk: 110, def: 90, spa: 85, spd: 91, spe: 60 },
  ivs: { hp: 31, atk: 1, def: 2, spa: 3, spd: 4, spe: 5 },
  evs: { hp: 1, atk: 2, def: 3, spa: 4, spd: 5, spe: 255 },
  moves: [
    { id: 57, pp: 15 },
    { id: 354, pp: 1 },
  ],
});
const mon3 = { ...swampert, generation: 3 as const };
const decode = (m: Partial<typeof mon3>) => decodePartyPk3(encodePartyPk3({ ...mon3, ...m }));

/** Un Swampert montado a mano con el formato del juego, sin pasar por nuestro codificador. */
function swampertByHand({ bit = 0, otId = 0xabcd1234, pid = 24 * 7 + 1, ppUps = 0 } = {}): Uint8Array {
  const buf = new Uint8Array(100);
  const dv = new DataView(buf.buffer);
  dv.setUint32(0, pid, true); // 169 % 24 = 1: orden ABDC
  dv.setUint32(4, otId, true);
  buf.set([0xcd, 0xbb, 0xff], 8); // «SA»
  buf[0x12] = 7;
  buf[0x13] = 2;
  const put = (at: number, v: number) => dv.setUint16(at, v, true);
  put(0x20, 285); // número interno; el nacional es el 260
  put(0x22, 139);
  buf[0x28] = ppUps;
  put(0x2c, 57);
  buf[0x34] = 15;
  // Tercero, el bloque D (varios); cuarto, el C (esfuerzo).
  dv.setUint32(0x38 + 4, (31 | (bit << 31)) >>> 0, true);
  buf[0x44] = 9;
  let sum = 0;
  for (let i = 0x20; i < 0x50; i += 2) sum += dv.getUint16(i, true);
  put(0x1c, sum);
  for (let i = 0x20; i < 0x50; i += 4) dv.setUint32(i, dv.getUint32(i, true) ^ pid ^ otId, true);
  buf[0x54] = 36;
  [100, 110, 1, 2, 3, 4, 5].forEach((v, i) => put(0x56 + i * 2, v));
  return buf;
}

describe('decodePartyPk3', () => {
  test('lee uno montado a mano: número nacional, bloques, mote y stats en su orden', () => {
    expect(decodePartyPk3(swampertByHand())).toEqual({
      generation: 3,
      pid: 169,
      species: 260,
      nickname: 'SA',
      level: 36,
      hp: 100,
      maxHp: 110,
      form: 0,
      egg: false,
      nature: 169 % 25,
      ability: 67,
      item: 139,
      stats: { hp: 110, atk: 1, def: 2, spe: 3, spa: 4, spd: 5 },
      ivs: { hp: 31, atk: 0, def: 0, spe: 0, spa: 0, spd: 0 },
      evs: { hp: 9, atk: 0, def: 0, spe: 0, spa: 0, spd: 0 },
      moves: [{ id: 57, pp: 15 }],
    });
  });

  test('ida y vuelta con cada orden de bloques', () => {
    for (let k = 0; k < 24; k++) {
      const pid = 24 * 1000 + k;
      expect(decode({ pid }), `orden ${k}`).toEqual({ ...mon3, pid, nature: pid % 25 });
    }
  });

  // Hoenn va en otro orden dentro del juego: Treecko es el 277, y Chimecho, el 411.
  test('ida y vuelta con todas las especies, en su número nacional', () => {
    for (let species = 1; species <= 386; species++) expect(decode({ species })?.species).toBe(species);
  });

  test.each([
    [251, 251],
    [252, 277],
    [276, 304],
    [277, 305],
    [290, 301],
    [358, 411],
    [386, 410],
  ])('la especie nacional %i es la %i del juego', (national, internal) => {
    const raw = encodePartyPk3({ ...mon3, pid: 0, species: national }); // PID y entrenador a 0: sin cifrar y en orden
    expect(new DataView(raw.buffer).getUint16(0x20, true)).toBe(internal);
  });

  test('la habilidad sale de un bit y de la especie', () => {
    expect(decode({ species: 280, ability: 28 })?.ability).toBe(28);
    expect(decode({ species: 280, ability: 36 })?.ability).toBe(36);
    // Con una sola habilidad, el bit no cambia nada.
    expect(decodePartyPk3(swampertByHand({ bit: 1 }))?.ability).toBe(67);
  });

  test('un huevo', () => {
    expect(decode({ egg: true })).toEqual({ ...mon3, egg: true });
  });

  test('la forma de Unown sale del PID, y Deoxys es siempre la de Velocidad', () => {
    expect(decode({ species: 201, pid: 0x01010101 })?.form).toBe(0b01010101 % 28);
    expect(decode({ species: 386 })?.form).toBe(3);
  });

  test('un mote en japonés, como el de los huevos', () => {
    const raw = encodePartyPk3({ ...mon3, pid: 0 });
    raw.set([0x60, 0x6f, 0x8b, 0xff], 8); // «タマゴ»
    raw[0x12] = 1;
    expect(decodePartyPk3(raw)?.nickname).toBe('タマゴ');
  });

  test('null si está a medio descifrar', () => {
    const raw = swampertByHand();
    const dv = new DataView(raw.buffer);
    for (let i = 0x20; i < 0x38; i += 4) dv.setUint32(i, dv.getUint32(i, true) ^ 169 ^ 0xabcd1234, true);
    expect(decodePartyPk3(raw)).toBeNull();
  });

  test.each<[string, (raw: Uint8Array) => void]>([
    ['huevo malo', (raw) => (raw[0x13] |= 1)],
    ['nivel 0', (raw) => (raw[0x54] = 0)],
    ['nivel 101', (raw) => (raw[0x54] = 101)],
    ['más PS que el máximo', (raw) => (raw[0x56] = 255)],
    ['sin máximo de PS', (raw) => raw.fill(0, 0x56, 0x5a)],
    ['estado imposible', (raw) => (raw[0x52] = 1)],
  ])('null con %s', (_, spoil) => {
    const raw = swampertByHand();
    spoil(raw);
    expect(decodePartyPk3(raw)).toBeNull();
  });

  test('null con otro tamaño, un hueco vacío o una especie que no existe', () => {
    expect(decodePartyPk3(swampertByHand().slice(0, 80))).toBeNull();
    expect(decodePartyPk3(new Uint8Array(PK3_PARTY_SIZE))).toBeNull();
    for (const internal of [0, 252, 276, 412]) {
      const raw = encodePartyPk3({ ...mon3, pid: 0 });
      const dv = new DataView(raw.buffer);
      dv.setUint16(0x1c, dv.getUint16(0x1c, true) + internal - dv.getUint16(0x20, true), true);
      dv.setUint16(0x20, internal, true);
      expect(decodePartyPk3(raw), `${internal}`).toBeNull();
    }
  });

  test('no toca los bytes que recibe', () => {
    const raw = swampertByHand();
    decodePartyPk3(raw);
    expect(raw).toEqual(swampertByHand());
  });
});

test('lo que cura un Centro Pokémon, con los Más PP de cada movimiento en dos bits', () => {
  const raw = swampertByHand({ ppUps: 0b1110 });
  raw[0x50] = 8; // envenenado
  expect(monCare3(raw)).toEqual({ egg: false, hp: 100, maxHp: 110, status: 8, moves: [{ id: 57, pp: 15, ppUps: 2 }] });
  const two = encodePartyPk3({ ...mon3, egg: true });
  expect(monCare3(two)).toEqual({
    egg: true,
    hp: 120,
    maxHp: 160,
    status: 0,
    moves: [
      { id: 57, pp: 15, ppUps: 0 },
      { id: 354, pp: 1, ppUps: 0 },
    ],
  });
  two[0x24] ^= 0xff;
  expect(monCare3(two)).toBeNull();
});

test('no se escribe una especie que no hay en la 3.ª generación', () => {
  expect(() => encodePartyPk3({ ...mon3, species: 387 })).toThrow();
});

test('editPk3 cambia solo lo que se le dice, y lo deja como lo espera el juego', () => {
  const raw = swampertByHand();
  const before = decodePartyPk3(raw)!;
  const edited = editPk3(raw, (mon) => mon.setUint32(PK3.exp, 125_000, true))!;
  expect(decodePartyPk3(edited)).toEqual(before);
  let exp = 0;
  editPk3(edited, (mon) => (exp = mon.getUint32(PK3.exp, true)));
  expect(exp).toBe(125_000);
  expect(editPk3(new Uint8Array(100), () => {})).toBeNull();
});
