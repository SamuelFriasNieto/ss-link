// WILD_ENCOUNTERS (ADR 0060): los salvajes del mapa actual, de la tabla que el juego tiene cargada. Solo lee. De la misma
// tabla salen los huecos para el segundo salvaje en pareja (ADR 0050).
import { type Memory, type RomReader, unavailable } from '@ss-link/core';
import type { WildArea, WildEncounters, WildHere, WildItem } from '@ss-link/family-pokemon';
import type { WildSlots } from '../duo-battle/wild';
import type { Program } from '../game';
import { loadAllEncounters } from './all-encounters';
import { ENCOUNTERS, johtoSlots, readEncounters } from './encounters';
import { loadHeldItems } from './items';
import { readSinnohEncounters, SINNOH, sinnohSlots } from './sinnoh-table';
import { type DailyLists, loadDailyLists, readSpecial } from './special';
import type { Texts } from '../texts';

export interface WildDeps {
  /** El mapa en marcha (`FieldSystem`), ya comprobado, o null. */
  field(): number | null;
  /** En el mapa en marcha, dónde señala sus eventos (`MapEvents`); en ellos, dónde está la tabla (ADR 0050). */
  events: number;
  encounters: number;
  read(address: number, length: number): Uint8Array | null;
  /** Esa tabla cargada como es, aunque el repelente constante le haya quitado las tasas (ADR 0065). */
  original?(table: Uint8Array, field: number): Uint8Array;
  /** La forma de la tabla del juego: cuánto mide y qué dice en ese mapa en marcha, o null si no cuadra. */
  table: { size: number; read(table: Uint8Array, field: number): WildHere | null; slots(table: Uint8Array, field: number): WildSlots | null };
  /** Los objetos que puede llevar cada especie, o null si aún no se saben. */
  items(): ReadonlyMap<number, WildItem[]> | null;
  texts: Texts;
}

export function wildEncounters(deps: WildDeps): WildEncounters {
  return {
    here() {
      const field = deps.field();
      if (!field) return unavailable(deps.texts.noMap);
      const table = loadedTable(deps, field);
      const here = table && deps.table.read(table, field);
      if (!here) return unavailable(deps.texts.noWild);
      const items = deps.items();
      if (items) for (const mon of here.groups.flatMap((g) => g.mons)) mon.items = items.get(mon.species) ?? [];
      return here;
    },
  };
}

/** La tabla de encuentros que ese mapa en marcha tiene cargada. */
function loadedTable(deps: Pick<WildDeps, 'events' | 'encounters' | 'read' | 'table' | 'original'>, field: number): Uint8Array | null {
  const events = u32(deps.read, field + deps.events);
  const table = events ? deps.read(events + deps.encounters, deps.table.size) : null;
  return table && (deps.original?.(table, field) ?? table);
}

function u32(read: WildDeps['read'], address: number): number | null {
  const bytes = read(address, 4);
  return bytes?.length === 4 ? new DataView(bytes.buffer, bytes.byteOffset, 4).getUint32(0, true) : null;
}

/** La de HG/SS: tres listas de hierba enteras, una por franja. */
export const johtoTable = (hour: () => number): WildDeps['table'] => ({
  size: ENCOUNTERS.size,
  read: (table) => readEncounters(table, hour()),
  slots: (table) => johtoSlots(table, hour()),
});

/** Los de todos los mapas, leídos una vez y compartiendo la lectura en curso. Nunca rechaza: un fallo es null y se reintenta. */
function allOnce(load: () => Promise<WildArea[] | null>): () => Promise<WildArea[] | null> {
  let known: Promise<WildArea[] | null> | null = null;
  return () =>
    (known ??= load().catch(() => {
      known = null;
      return null;
    }));
}

/** Lo que se lee de la ROM una sola vez, al pedirlo: una ROM sin esos datos no los tendrá después. */
function once<T>(load: (() => Promise<T | null>) | null): () => T | null {
  let value: T | null = null;
  let asked = false;
  return () => {
    if (!asked && load) {
      asked = true;
      load().then(
        (v) => (value = v),
        () => undefined,
      );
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
  original?: WildDeps['original'];
  texts: Texts;
}

export interface WildTable {
  encounters: WildEncounters;
  /** Los huecos de los que salen los salvajes al andar en ese mapa en marcha, o null si no se pueden leer. */
  slots(field: number): WildSlots | null;
}

/** La capacidad y los huecos, con los datos de un programa, o null si le faltan. */
export function wildOf(game: Program, { memory, region, rom, field, block, hour, original, texts }: WildSources): WildTable | null {
  const { field: layout, eventsEncounters, archives, wildSpecial } = game;
  if (!layout || eventsEncounters === undefined) return null;
  const read: WildDeps['read'] = (address, length) => memory.read(region, { address, length })?.bytes(address, length) ?? null;
  const lists = once<DailyLists>(rom && wildSpecial ? () => loadDailyLists(rom, wildSpecial) : null);
  const special = (at: number) => {
    const location = u32(read, at + layout.location);
    const map = location ? u32(read, location) : null;
    return wildSpecial && map !== null ? readSpecial(wildSpecial, { block: block(), map, read, lists: lists() }) : undefined;
  };
  const sinnohTable: WildDeps['table'] = {
    size: SINNOH.size,
    read: (table, at) => readSinnohEncounters(table, hour(), special(at)),
    slots: (table, at) => sinnohSlots(table, hour(), special(at)),
  };
  const deps: WildDeps = {
    field,
    events: layout.events,
    encounters: eventsEncounters,
    read,
    original,
    texts,
    table: game.wildTable === 'sinnoh' ? sinnohTable : johtoTable(hour),
    items: once(rom && archives ? () => loadHeldItems(rom, archives.personal) : null),
  };
  return {
    encounters: { ...wildEncounters(deps), ...(rom ? { all: allOnce(() => loadAllEncounters(rom, game)) } : {}) },
    slots(at) {
      const table = loadedTable(deps, at);
      return table && deps.table.slots(table, at);
    },
  };
}
