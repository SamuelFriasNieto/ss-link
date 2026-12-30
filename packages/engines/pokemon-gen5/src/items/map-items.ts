// MAP_ITEMS (ADR 0067): los objetos del mapa actual, en el suelo, ocultos y regalados. Qué hay y dónde sale de la ROM, una vez
// por mapa; si ya se han cogido, de las marcas de la partida. Solo lee.
import { type RomReader, type SessionContext, unavailable } from '@ss-link/core';
import type { MapItem, MapItems } from '@ss-link/family-pokemon';
import { program } from '../game';
import { flagIn, mapAt } from '../readers';
import { perMap, romStore } from '../rom-files';
import type { VersionData } from '../versions';
import { openZones } from '../zones';
import { type MapEvent, parseEvents } from './events';
import { giftsIn, groundItem, hiddenItem } from './scripts';
import { texts } from '../texts';

/** Los guiones comunes de cada objeto del suelo y de cada oculto. */
const GROUND = { from: 7000, to: 8000 };
const HIDDEN = { from: 8000, to: 9000 };
const within = (script: number, { from, to }: typeof GROUND) => script >= from && script < to;

/** `flags`: se tiene en cuanto esté puesta alguna. `script`: el guion que da un regalo. */
type RomItem = Omit<MapItem, 'taken'> & { flags: number[]; script?: number };

/** El mismo, en dos carteles o por dos caminos del guion que lo da, es uno solo, aunque cada camino ponga su marca. */
function merge(items: RomItem[]): RomItem[] {
  const merged: RomItem[] = [];
  for (const item of items) {
    const sameOne = (o: RomItem) => (o.script !== undefined && o.script === item.script) || o.flags.some((f) => item.flags.includes(f));
    const same = merged.find((o) => o.kind === item.kind && o.item === item.item && sameOne(o));
    if (same) same.flags = [...new Set([...same.flags, ...item.flags])];
    else merged.push({ ...item });
  }
  return merged;
}
const place = (event: MapEvent | undefined) => event?.at ?? { x: null, y: null };

/** Con qué leer los objetos de un mapa, o null si la ROM no los tiene donde debe. */
async function openItems(rom: RomReader): Promise<((map: number) => Promise<RomItem[] | null>) | null> {
  const store = romStore(rom);
  const { events, scripts } = program.archives;
  const [zones, ground, hidden] = await Promise.all([openZones(store), store.file(scripts, program.items.ground), store.file(scripts, program.items.hidden)]);
  if (!zones || !ground || !hidden) return null; // mejor no decir nada que decir que no hay objetos
  const eventsOf = async (n: number) => {
    const file = await store.file(events, n);
    return file && parseEvents(file);
  };
  // Las marcas que esconden a algún personaje, en cualquier mapa.
  const numbers = new Set(Array.from({ length: program.maps }, (_, map) => zones(map)!.events));
  const everyone = await Promise.all([...numbers].map(eventsOf));
  const hides = new Set(everyone.flatMap((e) => e?.people ?? []).map((p) => p.flag));
  return async (map) => {
    const zone = zones(map);
    if (!zone) return null;
    const [found, own] = await Promise.all([eventsOf(zone.events), store.file(scripts, zone.scripts)]);
    if (!found) return null;
    const { signs, people } = found;
    const items = [
      ...people.map((p): RomItem | null => {
        const given = within(p.script, GROUND) ? groundItem(ground, p.script - GROUND.from) : null;
        return given && { kind: 'ball', ...given, ...place(p), flags: [p.flag] };
      }),
      ...signs.map((s): RomItem | null => {
        const given = within(s.script, HIDDEN) ? hiddenItem(hidden, s.script - HIDDEN.from) : null;
        return given && { kind: 'hidden', item: given.item, count: given.count, ...place(s), flags: [given.flag] };
      }),
      ...(own ? giftsIn(own, hides) : []).map(({ script, flag, ...given }): RomItem => ({
        kind: 'gift',
        ...given,
        ...place([...people, ...signs].find((e) => e.script === script)),
        flags: [flag],
        script,
      })),
    ].filter((i) => i !== null);
    return merge(items);
  };
}

/** Sin `version`, o si no se ha encontrado lo suyo, no se sabe en qué mapa está el jugador. */
export function mapItems(ctx: SessionContext, rom: RomReader, version: VersionData | undefined): MapItems {
  const t = texts[ctx.locale];
  let opened: ReturnType<typeof openItems> | null = null;
  const known = perMap(async (map) => {
    const open = (opened ??= openItems(rom));
    // Un fallo de lectura no dice que no los haya: se vuelve a abrir.
    open.catch(() => (opened = null));
    return (await open)?.(map) ?? null;
  });
  return {
    here() {
      if (!version || version.missing) return unavailable(t.cannotRead);
      const view = ctx.memory();
      if (!view) return unavailable(t.noMemory);
      const map = mapAt(view, version);
      if (map === null) return unavailable(t.noMap);
      const items = known(map);
      if (!items) return unavailable(items === null ? t.noItems : t.readingItems);
      const now: MapItem[] = [];
      for (const { kind, item, count, x, y, flags } of items) {
        const set = flags.map((flag) => flagIn(view, version, flag));
        if (set.includes(null)) return unavailable(t.unreadableSave);
        now.push({ kind, item, count, x, y, taken: set.includes(true) });
      }
      return now;
    },
  };
}
