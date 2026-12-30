import { MemoryView } from '@ss-link/core';
import { describe, expect, test } from 'vitest';
import { partyMon } from '../testing';
import { readParty3, readSlots3 } from './party';
import { encodePartyPk3 } from './pk3';

const AT = 0x020244ec;
const BASE = 0x02024000;
const OFF = AT - BASE;
const treecko = { ...partyMon({ pid: 0x2222, species: 252, nickname: 'Treecko', level: 5, hp: 20, maxHp: 20, ability: 65 }), generation: 3 as const };
const ralts = { ...partyMon({ pid: 0x3333, species: 280, nickname: 'Ralts', level: 4, hp: 15, maxHp: 15, ability: 36 }), generation: 3 as const };

function ram({ half = false, bad = false } = {}): MemoryView {
  const buf = new Uint8Array(0x1000);
  buf.set(encodePartyPk3(treecko), OFF);
  buf.set(encodePartyPk3(ralts), OFF + 100);
  if (half) buf[OFF + 100 + 0x20] ^= 0xff;
  if (bad) buf[OFF + 100 + 0x13] |= 1;
  return new MemoryView({ name: 'main', base: BASE, size: buf.length }, buf);
}

test('lee los que dice la cantidad, de 100 en 100', () => {
  expect(readParty3(ram(), AT, 2)).toEqual([treecko, ralts]);
  expect(readParty3(ram(), AT, 1)).toEqual([treecko]);
});

test('el que está a medio descifrar sigue como en la lectura anterior, y sin ella se omite', () => {
  expect(readParty3(ram({ half: true }), AT, 2, [ralts, treecko])).toEqual([treecko, ralts]);
  expect(readParty3(ram({ half: true }), AT, 2)).toEqual([treecko]);
});

test('un huevo malo no vuelve de la lectura anterior', () => {
  expect(readParty3(ram({ bad: true }), AT, 2, [treecko, ralts])).toEqual([treecko]);
});

test('sin Pokémon no hay nada que leer, y una cantidad imposible o fuera de la memoria no es un equipo', () => {
  expect(readParty3(ram(), AT, 0)).toEqual([]);
  for (const count of [-1, 7, 1.5]) expect(readParty3(ram(), AT, count)).toBeNull();
  expect(readParty3(ram(), BASE + 0x1000 - 300, 1)).toBeNull();
});

describe('por huecos', () => {
  test('cada uno en el suyo, con null donde no hay o no se lee', () => {
    expect(readSlots3(ram(), AT)).toEqual([treecko, ralts, null, null, null, null]);
    const buf = ram({ bad: true });
    expect(readSlots3(buf, AT, [treecko, ralts])).toEqual([treecko, null, null, null, null, null]);
    expect(readSlots3(ram(), BASE + 0x1000 - 300)).toBeNull();
  });

  test('dos con el mismo PID, como los iguales de un entrenador: el que está a medias es el de su hueco', () => {
    const twin = { ...treecko, pid: ralts.pid };
    expect(readSlots3(ram({ half: true }), AT, [twin, ralts])?.[1]).toEqual(ralts);
  });
});
