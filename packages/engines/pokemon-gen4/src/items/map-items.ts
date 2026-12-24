// MAP_ITEMS (ADR 0067): los objetos del mapa actual, en el suelo, ocultos y regalados. Qué hay y dónde sale de la ROM, una vez
// por mapa; si ya se han cogido, de las marcas de la partida. Solo lee.
import { type RomReader, unavailable } from '@ss-link/core';
import type { MapItem, MapItems } from '@ss-link/family-pokemon';
import { openArm9, openNarc, romFiles } from '@ss-link/system-nds';
import type { Game, Program } from '../game';
import { flagsAt } from '../story/story';
import { mapHeaders } from '../text/places';
import { type MapEvent, parseEvents } from './events';
import { findHiddenItems } from './hidden-items';
import { type Gift, giftsIn, groundItem } from './scripts';

/** El archivo de eventos en la cabecera de un mapa (`MapHeader` de pret). El de guiones cambia: `scriptsColumn`. */
const EVENTS_COLUMN = 16;
/** Los guiones comunes de cada objeto del suelo y de cada oculto. */
const GROUND = { from: 7000, to: 8000 };
const HIDDEN = { from: 8000, to: 8800 };

/** Un objeto como sale de la ROM: cogido si está puesta alguna de sus marcas. */
type RomItem = Omit<MapItem, 'taken'> & { flags: number[] };
type ItemsProgram = Program & Pick<Game, 'mapItems' | 'varsFlags' | 'keyItems' | 'maps'>;
const hasItems = (program: Program): program is ItemsProgram =>
  program.mapItems !== undefined && program.varsFlags !== undefined && program.keyItems !== undefined && program.maps !== undefined;

const within = (script: number, { from, to }: typeof GROUND) => script >= from && script < to;

/** Más de lo que ocupa cualquier paquete de eventos: leer hasta aquí es leerlo entero. */
const WHOLE = 0x400000;

/** El mismo archivo, leído entero de una vez: a trozos, cada lectura esperaría a que el motor acabe su fotograma. */
async function inMemory(file: RomReader): Promise<RomReader> {
  const bytes = await file.read(0, WHOLE);
  return { read: async (offset, length) => bytes.subarray(offset, offset + length) };
}

/** El mismo objeto que da el mismo personaje, o con la misma marca, por dos caminos del guion es uno solo. */
function merge(gifts: Gift[]): Gift[] {
  const merged: Gift[] = [];
  for (const gift of gifts) {
    const same = merged.find((g) => g.item === gift.item && (g.script === gift.script || g.flags.some((f) => gift.flags.includes(f))));
    if (same) same.flags = [...new Set([...same.flags, ...gift.flags])];
    else merged.push({ ...gift });
  }
  return merged;
}

/** Abre la ROM y da con qué leer los objetos de un mapa, o null si no los tiene donde debe. */
async function openItems(rom: RomReader, program: ItemsProgram): Promise<((map: number) => Promise<RomItem[] | null>) | null> {
  const { mapItems: data, maps } = program;
  const lastItem = program.keyItems.to;
  const files = await romFiles(rom);
  const [eventsFile, scriptsFile] = [files.open(data.events), files.open(data.scripts)];
  const events = eventsFile && (await openNarc(await inMemory(eventsFile)));
  const scripts = scriptsFile && (await openNarc(scriptsFile));
  const headers = await mapHeaders(rom, maps);
  if (!events || !scripts || !headers) return null;
  const ground = await scripts.file(data.groundScripts);
  const code = (await openArm9(rom))?.code;
  const hidden = code ? findHiddenItems(code, lastItem) : null;
  // Las marcas que esconden a algún personaje, en cualquier mapa.
  const numbers = new Set(Array.from({ length: maps }, (_, map) => headers.u16(map, EVENTS_COLUMN)));
  const everyone = await Promise.all([...numbers].map(async (n) => parseEvents((await events.file(n)) ?? new Uint8Array())?.people ?? []));
  const hides = new Set(everyone.flat().map((p) => p.flag));
  if (!ground || !hidden) return null; // mejor no decir nada que decir que no hay objetos
  return async (map) => {
    if (map >= maps) return null;
    const [file, own] = await Promise.all([events.file(headers.u16(map, EVENTS_COLUMN)), scripts.file(headers.u16(map, data.scriptsColumn))]);
    const found = file && parseEvents(file);
    if (!found) return null;
    const balls = found.people.flatMap(({ script, flag, x, y }): RomItem[] => {
      const given = within(script, GROUND) ? groundItem(ground, script - GROUND.from, data, lastItem) : null;
      return given ? [{ kind: 'ball', ...given, x, y, flags: [flag] }] : [];
    });
    const concealed = found.signs.flatMap(({ script, x, y }): RomItem[] => {
      const index = script - HIDDEN.from;
      const given = within(script, HIDDEN) ? hidden.get(index) : undefined;
      return given ? [{ kind: 'hidden', ...given, x, y, flags: [data.hiddenFlags + index] }] : [];
    });
    const placeOf = (script: number): MapEvent | undefined => [...found.people, ...found.signs].find((e) => e.script === script);
    const gifts = merge(own ? giftsIn(own, data, lastItem, program.varsFlags.flags, hides) : []).map(({ item, count, flags, script }): RomItem => {
      const at = placeOf(script);
      return { kind: 'gift', item, count, x: at?.x ?? null, y: at?.y ?? null, flags };
    });
    return [...balls, ...concealed, ...gifts];
  };
}

export interface ItemsSources {
  rom: RomReader;
  /** El mapa en marcha, o null. */
  map(): number | null;
  /** El principio del bloque de la partida, o null si no se sabe. */
  block(): number | null;
  read(address: number, length: number): Uint8Array | null;
}

/** La capacidad, con los datos de un programa, o null si le faltan. */
export function mapItemsOf(program: Program, { rom, map, block, read }: ItemsSources): MapItems | null {
  if (!hasItems(program)) return null;
  let opened: ReturnType<typeof openItems> | null = null;
  /** Los de cada mapa: `undefined` mientras se leen, null si no se pueden leer. */
  const known = new Map<number, RomItem[] | null | undefined>();
  const itemsOf = (at: number) => {
    if (!known.has(at)) {
      known.set(at, undefined);
      (opened ??= openItems(rom, program))
        .then(async (open) => known.set(at, (await open?.(at)) ?? null))
        .catch(() => {
          // Un fallo de lectura no dice que no los haya: se vuelve a pedir.
          opened = null;
          known.delete(at);
        });
    }
    return known.get(at);
  };
  const flagsFrom = flagsAt(program);
  return {
    here() {
      const at = map();
      if (at === null) return unavailable('No hay mapa en marcha');
      const items = itemsOf(at);
      if (!items) return unavailable(items === null ? 'No se pueden leer los objetos de este mapa' : 'Leyendo los objetos del mapa');
      const save = block();
      const bits = save === null ? null : read(save + flagsFrom, program.varsFlags.flags / 8);
      if (!bits) return unavailable('No se puede leer la partida');
      return items.map(({ flags, ...item }) => ({ ...item, taken: flags.some((f) => ((bits[f >> 3] >> (f & 7)) & 1) === 1) }));
    },
  };
}
