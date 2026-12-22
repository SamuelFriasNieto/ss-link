import { isUnavailable } from '@ss-link/core';
import type { WildItem } from '@ss-link/family-pokemon';
import { describe, expect, test } from 'vitest';
import { ENCOUNTERS } from '../duo-battle/wild';
import { game as program } from '../game';
import { johtoTable, wildEncounters, type WildDeps } from './wild-encounters';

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

const at = (deps: Pick<WildDeps, 'field' | 'read' | 'items'>) =>
  wildEncounters({ ...deps, events: program.field.events, encounters: program.eventsEncounters, table: johtoTable(() => 12) });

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

  test('no disponible sin mapa en marcha, sin eventos o con una tabla que no cuadra', () => {
    expect(isUnavailable(at({ field: () => null, read: game(), items: () => null }).here())).toBe(true);
    expect(isUnavailable(at({ field: () => FIELD, read: game({ events: 0 }), items: () => null }).here())).toBe(true);
    expect(isUnavailable(at({ field: () => FIELD, read: game({ species: [900] }), items: () => null }).here())).toBe(true);
    expect(isUnavailable(at({ field: () => FIELD, read: () => null, items: () => null }).here())).toBe(true);
  });
});
