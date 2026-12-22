// WILD_ENCOUNTERS (ADR 0060): los salvajes del mapa actual, de la tabla que el juego tiene cargada. Solo lee.
import { game } from '../game';
import { unavailable } from '@ss-link/core';
import type { WildEncounters, WildItem } from '@ss-link/family-pokemon';
import { ENCOUNTERS } from '../duo-battle/wild';
import { readEncounters } from './encounters';

/** En el mapa en marcha (`FieldSystem`), sus eventos (`MapEvents`); en ellos, la tabla de encuentros (ADR 0050). */
const FIELD_EVENTS = game.field.events;
const EVENTS_ENCOUNTERS = game.eventsEncounters;

export interface WildDeps {
  /** El mapa en marcha, ya comprobado (`FieldWatch`), o null. */
  field(): number | null;
  read(address: number, length: number): Uint8Array | null;
  /** La hora de la consola. */
  hour(): number;
  /** Los objetos que puede llevar cada especie, o null si aún no se saben. */
  items(): ReadonlyMap<number, WildItem[]> | null;
}

export function wildEncounters(deps: WildDeps): WildEncounters {
  return {
    here() {
      const field = deps.field();
      if (!field) return unavailable('No hay mapa en marcha');
      const pointer = deps.read(field + FIELD_EVENTS, 4);
      const events = pointer?.length === 4 ? new DataView(pointer.buffer, pointer.byteOffset, 4).getUint32(0, true) : 0;
      const table = events ? deps.read(events + EVENTS_ENCOUNTERS, ENCOUNTERS.size) : null;
      const here = table && readEncounters(table, deps.hour());
      if (!here) return unavailable('No se puede leer la tabla de encuentros del mapa');
      const items = deps.items();
      if (items) for (const mon of here.groups.flatMap((g) => g.mons)) mon.items = items.get(mon.species) ?? [];
      return here;
    },
  };
}
