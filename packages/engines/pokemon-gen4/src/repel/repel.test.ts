import { isUnavailable, type MemoryRegion, MemoryView } from '@ss-link/core';
import { beforeEach, describe, expect, test } from 'vitest';
import { dataFor, type Program } from '../game';
import { ENCOUNTERS, TABLE } from '../wild/encounters';
import { SINNOH } from '../wild/sinnoh-table';
import { GameRepel } from './repel';

const REGION: MemoryRegion = { name: 'main', base: 0x02200000, size: 0x100000 };
const [FIELD, EVENTS, BLOCK] = [0x02280000, 0x022a4000, 0x0220e000];
const TABLE_AT = EVENTS + 0x920;
/** En HG/SS, los pasos del Repelente: su parte de la partida y, en ella, su sitio. */
const STEPS = BLOCK + 0x68b4 + 0x65;

/** Una tabla de HG/SS con esas tasas de hierba y de Surf. */
function johto(land: number, surf: number, level = 5): Uint8Array {
  const table = new Uint8Array(ENCOUNTERS.size);
  table[TABLE.landRate] = land;
  table[TABLE.surfRate] = surf;
  table.fill(level, ENCOUNTERS.levels, ENCOUNTERS.levels + 12);
  return table;
}

function setup(program: Program = dataFor('heart-gold')) {
  const raw = new Uint8Array(REGION.size);
  const view = new MemoryView(REGION, raw);
  const at = (address: number) => address - REGION.base;
  const w32 = (address: number, n: number) => new DataView(raw.buffer).setUint32(at(address), n, true);
  w32(FIELD + program.field!.events, EVENTS);
  const state = {
    field: { at: FIELD, map: 7, busy: false } as { at: number; map: number; busy: boolean } | null,
    unknown: false,
    writes: 0,
    rom: new Map<number, Uint8Array>(),
  };
  const repel = () =>
    new GameRepel(program as never, {
      locale: 'es',
      read: (address, length) => view.bytes(address, length),
      write(address, bytes) {
        state.writes++;
        raw.set(bytes, at(address));
        return true;
      },
      field: () => state.field,
      unknown: () => state.unknown,
      block: () => BLOCK,
      romTable: (map) => state.rom.get(map) ?? null,
    });
  return {
    state,
    make: repel,
    w32,
    load: (table: Uint8Array) => raw.set(table, at(TABLE_AT)),
    table: () => raw.slice(at(TABLE_AT), at(TABLE_AT) + SINNOH.size),
    byte: (address: number) => raw[at(address)],
    put: (address: number, value: number) => void (raw[at(address)] = value),
  };
}

let g: ReturnType<typeof setup>;
let repel: GameRepel;
const rates = () => [g.table()[TABLE.landRate], g.table()[TABLE.surfRate]];
beforeEach(() => {
  g = setup();
  g.load(johto(25, 10));
  repel = g.make();
});

describe('todos: al andar no sale ninguno', () => {
  test('pone a cero las tasas de hierba y Surf, y al apagarlo las devuelve', () => {
    expect(repel.apply('all')).toBe(true);
    expect(rates()).toEqual([0, 0]);
    expect(repel.blocksAll()).toBe(true);
    repel.apply('off');
    expect(rates()).toEqual([25, 10]);
    expect(repel.blocksAll()).toBe(false);
  });

  test('en el mapa siguiente, otra vez, y devuelve las suyas', () => {
    repel.apply('all');
    g.state.field!.map = 8;
    g.load(johto(15, 0, 9));
    repel.apply('all');
    expect(rates()).toEqual([0, 0]);
    repel.apply('off');
    expect(rates()).toEqual([15, 0]);
  });

  test('las de un estado guardado con él puesto en otra sesión salen de la ROM', () => {
    g.load(johto(0, 0));
    repel.apply('off');
    expect(rates()).toEqual([0, 0]); // la ROM aún se está leyendo
    g.state.rom.set(7, johto(25, 10));
    repel.apply('off');
    expect(rates()).toEqual([25, 10]);
  });

  test('si la tabla cargada no es la de ese mapa (se está cambiando de uno a otro), no la toca', () => {
    g.state.rom.set(7, johto(25, 10));
    g.load(johto(15, 0, 9));
    repel.apply('off');
    expect(rates()).toEqual([15, 0]);
    expect(g.state.writes).toBe(0);
  });

  test('quien lee la tabla la ve como es, sin cambiar la memoria', () => {
    repel.apply('all');
    const seen = repel.original(g.table(), 7);
    expect([seen[TABLE.landRate], seen[TABLE.surfRate]]).toEqual([25, 10]);
    expect(rates()).toEqual([0, 0]);
  });

  test('sin mapa en marcha no toca nada', () => {
    g.state.field = null;
    expect(repel.apply('all')).toBe(true);
    expect(g.state.writes).toBe(0);
  });

  test('en Sinnoh, las tasas de su tabla', () => {
    g = setup(dataFor('platinum'));
    const table = new Uint8Array(SINNOH.size);
    const dv = new DataView(table.buffer);
    dv.setUint32(SINNOH.landRate, 30, true);
    dv.setUint32(SINNOH.surf, 10, true);
    g.load(table);
    repel = g.make();
    repel.apply('all');
    const now = () => [SINNOH.landRate, SINNOH.surf].map((at) => new DataView(g.table().buffer).getUint32(at, true));
    expect(now()).toEqual([0, 0]);
    repel.apply('off');
    expect(now()).toEqual([30, 10]);
  });
});

describe('solo débiles: como el Repelente del juego', () => {
  test('mantiene dos pasos, aunque se anden, y al apagarlo no queda ninguno', () => {
    repel.apply('weak');
    expect(g.byte(STEPS)).toBe(2);
    g.put(STEPS, 1);
    repel.apply('weak');
    expect(g.byte(STEPS)).toBe(2);
    expect(rates()).toEqual([25, 10]);
    repel.apply('off');
    expect(g.byte(STEPS)).toBe(0);
  });

  test('un Repelente del jugador se gasta antes, y al apagarlo sigue', () => {
    g.put(STEPS, 100);
    repel.apply('weak');
    expect(g.byte(STEPS)).toBe(100);
    repel.apply('off');
    expect(g.byte(STEPS)).toBe(100);
  });

  test('los pasos que ya estaban puestos en un estado guardado también se quitan al apagarlo', () => {
    g.put(STEPS, 2);
    repel.apply('weak');
    repel.apply('off');
    expect(g.byte(STEPS)).toBe(0);
  });

  test('con el mapa ocupado no toca la partida: puede estar guardándose', () => {
    g.state.field!.busy = true;
    repel.apply('weak');
    expect(g.byte(STEPS)).toBe(0);
    g.state.field!.busy = false;
    repel.apply('weak');
    g.state.field!.busy = true;
    repel.apply('off');
    expect(g.byte(STEPS)).toBe(2);
    g.state.field!.busy = false;
    repel.apply('off');
    expect(g.byte(STEPS)).toBe(0);
  });

  test('al pasar a todos, quita los pasos y las tasas', () => {
    repel.apply('weak');
    repel.apply('all');
    expect([g.byte(STEPS), ...rates()]).toEqual([0, 0, 0]);
    repel.apply('weak');
    expect([g.byte(STEPS), ...rates()]).toEqual([2, 25, 10]);
  });

  test('en Platino, su parte de la partida se busca en el índice, y si no cuadra no escribe', () => {
    const platinum = dataFor('platinum');
    const { pages } = platinum.wildSpecial!;
    const entry = BLOCK + pages.at + 25 * pages.size;
    g = setup(platinum);
    repel = g.make();
    repel.apply('weak');
    expect(g.state.writes).toBe(0);
    g.w32(entry, 25);
    g.w32(entry + pages.location, 0x7f24);
    repel.apply('weak');
    expect(g.byte(BLOCK + pages.data + 0x7f24 + 0x14f)).toBe(2);
  });
});

test('apagado y sin haberlo usado no escribe nada', () => {
  repel.apply('off');
  expect(g.state.writes).toBe(0);
});

test('en una versión que no se reconoce dice que no se puede', () => {
  g.state.unknown = true;
  g.state.field = null;
  expect(isUnavailable(repel.apply('all'))).toBe(true);
});
