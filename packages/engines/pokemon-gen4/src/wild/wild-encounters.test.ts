import { isUnavailable, MemoryView, type Memory } from '@ss-link/core';
import type { WildItem } from '@ss-link/family-pokemon';
import { narcFile, ndsRom } from '@ss-link/system-nds/testing';
import { describe, expect, test, vi } from 'vitest';
import { dataFor, game as program } from '../game';
import { ENCOUNTERS } from './encounters';
import { johtoTable, wildEncounters, wildOf, type WildDeps } from './wild-encounters';
import { texts } from '../texts';

const FIELD = 0x02280000;
const EVENTS = 0x022a4000;
const PIDGEY = 16;
const SENTRET = 161;

/** Memoria de mentira: el mapa en marcha señala sus eventos y, en `+0x920`, la tabla de encuentros. */
function game({ events = EVENTS, species = [PIDGEY, SENTRET] } = {}) {
  const mem = new Map<number, Uint8Array>();
  const pointer = new Uint8Array(4);
  new DataView(pointer.buffer).setUint32(0, events, true);
  mem.set(FIELD + 0x14, pointer);
  const table = new Uint8Array(ENCOUNTERS.size);
  const dv = new DataView(table.buffer);
  table[0] = 10;
  for (let i = 0; i < 12; i++) {
    table[ENCOUNTERS.levels + i] = 3;
    for (const at of [ENCOUNTERS.morning, ENCOUNTERS.day, ENCOUNTERS.night]) dv.setUint16(at + i * 2, species[i % species.length], true);
  }
  mem.set(EVENTS + 0x920, table);
  return (address: number, length: number) => mem.get(address)?.subarray(0, length) ?? null;
}

const at = (deps: Pick<WildDeps, 'field' | 'read' | 'items' | 'original'>) =>
  wildEncounters({ ...deps, texts: texts.es, events: program.field.events, encounters: program.eventsEncounters, table: johtoTable(() => 12) });

describe('wildEncounters', () => {
  test('los salvajes de la tabla que el juego tiene cargada, con los objetos que pueden llevar', () => {
    const items = new Map<number, WildItem[]>([[SENTRET, [{ item: 155, chance: 5 }]]]);
    const here = at({ field: () => FIELD, read: game(), items: () => items }).here();
    expect(here).toEqual({
      period: null,
      groups: [
        {
          method: 'grass',
          mons: [
            { species: PIDGEY, min: 3, max: 3, chance: 50, items: [] },
            { species: SENTRET, min: 3, max: 3, chance: 50, items: [{ item: 155, chance: 5 }] },
          ],
        },
      ],
    });
  });

  test('sin los objetos (aún no se han leído de la ROM), sin objetos', () => {
    const here = at({ field: () => FIELD, read: game(), items: () => null }).here();
    expect(isUnavailable(here) ? here : here.groups[0].mons.every((m) => m.items.length === 0)).toBe(true);
  });

  test('con las tasas a cero por el repelente constante, los de la tabla como es', () => {
    const read = game();
    const whole = read(EVENTS + 0x920, ENCOUNTERS.size)!.slice();
    read(EVENTS + 0x920, ENCOUNTERS.size)![0] = 0;
    const deps = { field: () => FIELD, read, items: () => null };
    expect(at(deps).here()).toMatchObject({ groups: [] });
    expect(at({ ...deps, original: (_table: Uint8Array, field: number) => (field === FIELD ? whole : _table) }).here()).toMatchObject({
      groups: [{ method: 'grass' }],
    });
  });

  test('no disponible sin mapa en marcha, sin eventos o con una tabla que no cuadra', () => {
    expect(isUnavailable(at({ field: () => null, read: game(), items: () => null }).here())).toBe(true);
    expect(isUnavailable(at({ field: () => FIELD, read: game({ events: 0 }), items: () => null }).here())).toBe(true);
    expect(isUnavailable(at({ field: () => FIELD, read: game({ species: [900] }), items: () => null }).here())).toBe(true);
    expect(isUnavailable(at({ field: () => FIELD, read: () => null, items: () => null }).here())).toBe(true);
  });
});

test('en Platino, los objetos y los Pokémon del día salen de la ROM la primera vez que se piden', async () => {
  const platinum = dataFor('platinum');
  const { wildSpecial, archives, field: layout } = platinum;
  const [BASE, BLOCK, LOCATION] = [0x02200000, 0x0227e000, 0x0227d000];
  const view = new MemoryView({ name: 'main', base: BASE, size: 0x100000 }, new Uint8Array(0x100000));
  const put = (address: number, n: number) => new DataView(view.raw.buffer).setUint32(address - BASE, n, true);
  put(FIELD + layout!.events, EVENTS);
  put(FIELD + layout!.location, LOCATION);
  put(LOCATION, wildSpecial!.marshMaps[0]);
  const table = EVENTS + 0x920;
  put(table, 30);
  for (let i = 0; i < 12; i++) {
    put(table + 4 + i * 8, 28);
    put(table + 8 + i * 8, PIDGEY);
  }
  for (let at = 0x64; at < 0x8c; at += 4) put(table + at, PIDGEY);
  put(BLOCK + 0x20024 + 25 * 16, 25);
  put(BLOCK + 0x20024 + 25 * 16 + 8, 0x7f24);
  const words = (n: number, species: number) => new Uint8Array(new Uint32Array(n).fill(species).buffer);
  const personal = Array.from({ length: SENTRET + 1 }, () => new Uint8Array(44));
  personal[SENTRET][14] = 155;
  const rom = ndsRom({
    [archives!.personal]: narcFile(personal),
    [wildSpecial!.archive]: narcFile([...Array(8).fill(new Uint8Array(4)), words(16, 1), words(32, 1), words(32, SENTRET)]),
  });
  const { encounters: wild, slots } = wildOf(platinum, {
    texts: texts.es,
    memory: { read: () => view } as unknown as Memory,
    region: 'main',
    rom: { read: async (offset, length) => rom.slice(offset, offset + length) },
    field: () => FIELD,
    block: () => BLOCK,
    hour: () => 12,
  })!;
  wild.here();
  await vi.waitFor(() =>
    expect(wild.here()).toMatchObject({
      groups: [{ method: 'grass' }, { variant: 'daily', active: true, mons: [{ species: SENTRET, chance: 10, items: [{ item: 155, chance: 5 }] }] }],
    }),
  );
  // Los salvajes en pareja eligen el segundo con lo mismo: los del día, en los huecos 6 y 7 (#226).
  expect(slots(FIELD)?.land[0].map((s) => s.species)).toEqual([...Array(6).fill(PIDGEY), SENTRET, SENTRET, ...Array(4).fill(PIDGEY)]);
});

describe('all', () => {
  const sources = { texts: texts.es, memory: { read: () => null } as unknown as Memory, region: 'main', field: () => null, block: () => null, hour: () => 12 };

  test('un fallo de lectura es null y se reintenta; lo leído no se vuelve a leer', async () => {
    const empty = ndsRom({ otro: new Uint8Array(4) });
    const read = vi
      .fn<(at: number, length: number) => Promise<Uint8Array>>()
      .mockRejectedValueOnce(new Error('sin disco'))
      .mockImplementation(async (at: number, length: number) => empty.slice(at, at + length));
    const { all } = wildOf(program, { ...sources, rom: { read } })!.encounters;
    expect(await all!()).toBeNull();
    const failed = read.mock.calls.length;
    await all!();
    const again = read.mock.calls.length;
    expect(again).toBeGreaterThan(failed);
    await all!();
    expect(read.mock.calls.length).toBe(again);
  });

  test('sin la ROM no se ofrece', () => {
    expect(wildOf(program, { ...sources, rom: undefined })!.encounters.all).toBeUndefined();
  });
});
