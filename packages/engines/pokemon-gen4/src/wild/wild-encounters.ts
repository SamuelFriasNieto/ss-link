// WILD_ENCOUNTERS (ADR 0060): los salvajes del mapa actual, de la tabla que el juego tiene cargada. Solo lee.
import { type Memory, type RomReader, unavailable } from '@ss-link/core';
import type { WildEncounters, WildHere, WildItem } from '@ss-link/family-pokemon';
import { ENCOUNTERS } from '../duo-battle/wild';
import type { Program } from '../game';
import { readEncounters } from './encounters';
import { loadHeldItems } from './items';
import { readSinnohEncounters, SINNOH } from './sinnoh-table';
import { type DailyLists, loadDailyLists, readSpecial } from './special';

export interface WildDeps {
  /** El mapa en marcha (`FieldSystem`), ya comprobado, o null. */
  field(): number | null;
  /** En el mapa en marcha, dónde señala sus eventos (`MapEvents`); en ellos, dónde está la tabla (ADR 0050). */
  events: number;
  encounters: number;
  read(address: number, length: number): Uint8Array | null;
  /** La forma de la tabla del juego: cuánto mide y qué dice en ese mapa en marcha, o null si no cuadra. */
  table: { size: number; read(table: Uint8Array, field: number): WildHere | null };
  /** Los objetos que puede llevar cada especie, o null si aún no se saben. */
  items(): ReadonlyMap<number, WildItem[]> | null;
}

export function wildEncounters(deps: WildDeps): WildEncounters {
  return {
    here() {
      const field = deps.field();
      if (!field) return unavailable('No hay mapa en marcha');
      const events = u32(deps.read, field + deps.events);
      const table = events ? deps.read(events + deps.encounters, deps.table.size) : null;
      const here = table && deps.table.read(table, field);
      if (!here) return unavailable('No se puede leer la tabla de encuentros del mapa');
      const items = deps.items();
      if (items) for (const mon of here.groups.flatMap((g) => g.mons)) mon.items = items.get(mon.species) ?? [];
      return here;
    },
  };
}

function u32(read: WildDeps['read'], address: number): number | null {
  const bytes = read(address, 4);
  return bytes?.length === 4 ? new DataView(bytes.buffer, bytes.byteOffset, 4).getUint32(0, true) : null;
}

/** La de HG/SS: tres listas de hierba enteras, una por franja. */
export const johtoTable = (hour: () => number): WildDeps['table'] => ({ size: ENCOUNTERS.size, read: (table) => readEncounters(table, hour()) });

/** Lo que se lee de la ROM una sola vez, al pedirlo: una ROM sin esos datos no los tendrá después. */
function once<T>(load: (() => Promise<T | null>) | null): () => T | null {
  let value: T | null = null;
  let asked = false;
  return () => {
    if (!asked && load) {
      asked = true;
      load().then((v) => (value = v), () => undefined);
    }
    return value;
  };
}

export interface WildSources {
  memory: Memory;
  region: string;
  rom: RomReader | undefined;
  field(): number | null;
  /** El principio del bloque de la partida, o null si no se sabe. */
  block(): number | null;
  /** La hora de la consola. */
  hour(): number;
}

/** La capacidad con los datos de un programa, o null si le faltan. */
export function wildOf(game: Program, { memory, region, rom, field, block, hour }: WildSources): WildEncounters | null {
  const { field: layout, eventsEncounters, archives, wildSpecial } = game;
  if (!layout || eventsEncounters === undefined) return null;
  const read: WildDeps['read'] = (address, length) => memory.read(region, { address, length })?.bytes(address, length) ?? null;
  const lists = once<DailyLists>(rom && wildSpecial ? () => loadDailyLists(rom, wildSpecial) : null);
  const sinnohTable: WildDeps['table'] = {
    size: SINNOH.size,
    read(table, at) {
      const location = u32(read, at + layout.location);
      const map = location ? u32(read, location) : null;
      const special = wildSpecial && map !== null ? readSpecial(wildSpecial, { block: block(), map, read, lists: lists() }) : undefined;
      return readSinnohEncounters(table, hour(), special);
    },
  };
  return wildEncounters({
    field,
    events: layout.events,
    encounters: eventsEncounters,
    read,
    table: game.wildTable === 'sinnoh' ? sinnohTable : johtoTable(hour),
    items: once(rom && archives ? () => loadHeldItems(rom, archives.personal) : null),
  });
}
