import { narcFile, ndsRom } from '@ss-link/system-nds/testing';
import { describe, expect, test } from 'vitest';
import { dataFor } from '../game';
import { loadDailyLists, readSpecial } from './special';

const data = dataFor('platinum').wildSpecial!;
const BLOCK = 0x0227e1a0;
const ENCOUNTERS = 0x7f24;
const DEX = 0x1328;
const ROUTE_203 = 344;
const [GARDEN, MARSH_1, MARSH_3] = [287, 504, 506];
const words = (list: number[]) => new Uint8Array(new Uint32Array(list).buffer);
const lists = {
  garden: Array.from({ length: 16 }, (_, i) => 100 + i),
  marsh: { national: Array.from({ length: 32 }, (_, i) => 200 + i), local: Array.from({ length: 32 }, (_, i) => 300 + i) },
};

/** La partida en memoria: el índice de sus partes, los encuentros especiales y la marca de la Pokédex Nacional. */
function save({ marsh = 0, swarm = 0, enabled = 0, garden = [0xffff, 0xffff], national = 0, part = 25 } = {}) {
  const mem = new Uint8Array(0x21000);
  const dv = new DataView(mem.buffer);
  const page = (n: number, at: number, id = n) => {
    dv.setUint32(0x20024 + n * 16, id, true);
    dv.setUint32(0x20024 + n * 16 + 8, at, true);
  };
  page(7, DEX);
  page(25, ENCOUNTERS, part);
  mem[0x14 + DEX + 0x31b] = national;
  const at = 0x14 + ENCOUNTERS;
  dv.setUint32(at, marsh, true);
  dv.setUint32(at + 4, swarm, true);
  garden.forEach((g, i) => dv.setUint16(at + 12 + i * 2, g, true));
  mem[at + 0x14e] = enabled;
  return (address: number, length: number) =>
    address >= BLOCK && address + length <= BLOCK + mem.length ? mem.slice(address - BLOCK, address - BLOCK + length) : null;
}
const special = (map: number, s: Parameters<typeof save>[0], l: typeof lists | null = lists) =>
  readSpecial(data, { block: BLOCK, map, read: save(s), lists: l });

describe('readSpecial', () => {
  test('el enjambre de hoy, solo en su mapa y si el juego ya los tiene activados', () => {
    // 24 % 22 = 2: la Ruta 203. Es un número sin signo.
    expect(special(ROUTE_203, { swarm: 24, enabled: 1 }).swarm).toBe(true);
    expect(special(ROUTE_203, { swarm: 24, enabled: 0 }).swarm).toBe(false);
    expect(special(ROUTE_203, { swarm: 3, enabled: 1 }).swarm).toBe(false);
    expect(special(ROUTE_203, { swarm: 22 * 0xb000000 + 2, enabled: 1 }).swarm).toBe(true);
  });

  test('el Jardín Trofeo: con la Pokédex Nacional, los dos que tenga', () => {
    expect(special(GARDEN, { national: 1, garden: [3, 5] }).daily).toEqual([103, 105]);
    expect(special(GARDEN, { national: 1, garden: [3, 0xffff] }).daily).toEqual([103, null]);
    expect(special(GARDEN, { national: 1 }).daily).toBeNull();
    expect(special(GARDEN, { national: 0, garden: [3, 5] }).daily).toBeNull();
    expect(special(ROUTE_203, { national: 1, garden: [3, 5] }).daily).toBeNull();
  });

  test('el Gran Pantano: uno por zona, de otra lista con la Pokédex Nacional', () => {
    const marsh = 4 | (31 << 10);
    expect(special(MARSH_1, { marsh }).daily).toEqual([304, 304]);
    expect(special(MARSH_1, { marsh, national: 1 }).daily).toEqual([204, 204]);
    expect(special(MARSH_3, { marsh }).daily).toEqual([331, 331]);
  });

  test('sin las listas de la ROM, o si la partida no cuadra, nada especial', () => {
    expect(special(GARDEN, { national: 1, garden: [3, 5] }, null)).toEqual({ swarm: false, daily: null });
    expect(special(GARDEN, { national: 1, garden: [40, 5] }).daily).toEqual([null, 105]);
    expect(special(ROUTE_203, { swarm: 24, enabled: 1, part: 9 })).toEqual({ swarm: false, daily: null });
    expect(readSpecial(data, { block: null, map: ROUTE_203, read: save(), lists })).toEqual({ swarm: false, daily: null });
  });
});

describe('loadDailyLists', () => {
  const reader = (rom: Uint8Array) => ({ read: async (offset: number, length: number) => rom.slice(offset, offset + length) });
  const files = (garden: number[]) => [...Array(8).fill(new Uint8Array(4)), words(garden), words(lists.marsh.national), words(lists.marsh.local)];

  test('salen de la ROM', async () => {
    expect(await loadDailyLists(reader(ndsRom({ [data.archive]: narcFile(files(lists.garden)) })), data)).toEqual(lists);
  });
  test('sin el archivo, o con una lista de otra forma, null', async () => {
    expect(await loadDailyLists(reader(ndsRom({ otro: narcFile([words([1])]) })), data)).toBeNull();
    expect(await loadDailyLists(reader(ndsRom({ [data.archive]: narcFile(files([1, 2])) })), data)).toBeNull();
  });
});
