// WILD_ENCOUNTERS (ADR 0060). Qué sale en cada mapa se lee de la ROM: la tabla que el juego tiene cargada es solo la de esta
// estación, y no dice si cambia con ella. De la memoria, qué mapa y qué estación son, y si hoy hay enjambre. Solo lee.
import { type RomReader, type SessionContext, unavailable } from '@ss-link/core';
import type { WildArea, WildAreaGroup, WildEncounters, WildGroup, WildItem, WildMon, WildPeriod } from '@ss-link/family-pokemon';
import { program } from '../game';
import { flagIn, follow, mapAt, saveAt } from '../readers';
import { perMap, romStore, type RomStore } from '../rom-files';
import type { VersionData } from '../versions';
import { openZones, type Zone } from '../zones';
import { byChance, parseTables } from './table';
import { texts } from '../texts';

const SEASONS: readonly WildPeriod[] = ['spring', 'summer', 'autumn', 'winter'];
/** Lo que lleva un salvaje, en los datos de su especie: lo normal, lo raro y lo que solo sale en la hierba oscura. */
const HELD = { at: 0x0c, chances: [50, 5, 1] };

/** Los salvajes de un mapa: una lista, o una por estación, y el enjambre que puede tener. */
interface MapWild {
  tables: WildGroup[][];
  swarm: WildMon | null;
}

/** Como lo reparte el juego: si lo normal y lo raro son lo mismo, lo lleva siempre. */
function heldItems(data: Uint8Array | null, dark: boolean): WildItem[] {
  if (!data || data.length < HELD.at + 6) return [];
  const [common, rare, rarest] = [0, 1, 2].map((i) => data[HELD.at + i * 2] | (data[HELD.at + i * 2 + 1] << 8));
  if (common === rare) return common ? [{ item: common, chance: 100 }] : [];
  return [common, rare, dark ? rarest : 0].map((item, i) => ({ item, chance: HELD.chances[i] })).filter((held) => held.item);
}

/** `outbreaksOf`: la especie del enjambre que puede tener cada mapa. Los de una versión sin datos se están leyendo de la ROM. */
function reader(store: RomStore, outbreaksOf: () => Promise<ReadonlyMap<number, number>>) {
  /** Los datos de cada especie, que sale en muchos mapas, se leen una vez. */
  const known = new Map<number, Promise<Uint8Array | null>>();
  const itemsOf = async (species: number, dark = false) => {
    const data = known.get(species) ?? store.file(program.archives.species, species);
    known.set(species, data);
    data.catch(() => known.delete(species));
    return heldItems(await data, dark);
  };
  /** Null si no se pueden leer; sin tablas, no salen. */
  return async (map: number, zone: Zone): Promise<MapWild | null> => {
    if (zone.encounters === 0xffff) return { tables: [[]], swarm: null };
    const file = await store.file(program.archives.encounters, zone.encounters);
    const tables = file && parseTables(file);
    if (!tables) return null;
    // Todas a la vez: una detrás de otra, cada lectura esperaría a que el motor acabe su fotograma.
    await Promise.all(tables.flat().flatMap(({ method, mons }) => mons.map(async (mon) => (mon.items = await itemsOf(mon.species, method === 'dark-grass')))));
    const species = tables.flat().some((g) => g.method === 'grass') ? (await outbreaksOf()).get(map) : undefined;
    const { min, max, chance } = program.outbreaks;
    return { tables, swarm: species === undefined ? null : { species, min, max, chance, items: await itemsOf(species) } };
  };
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** La hierba con el enjambre dentro: los demás salen en lo que deja libre. */
function withSwarm(group: WildGroup, swarm: WildMon): WildGroup {
  const rest = group.mons.map((m) => ({ ...m, chance: Math.round(m.chance * (100 - swarm.chance)) / 100 }));
  return { ...group, mons: byChance([swarm, ...rest]) };
}

/** Los de un mapa en cualquier momento: el método que cambia con la estación, una vez por estación. */
function anytime({ tables, swarm }: MapWild): WildAreaGroup[] {
  const methods = [...new Set(tables.flat().map((g) => g.method))];
  const groups = methods.flatMap((method) => {
    const each = tables.map((groups) => groups.find((g) => g.method === method));
    if (each.every((g) => same(g, each[0]))) return each[0] ? [each[0]] : [];
    return each.flatMap((g, i) => (g ? [{ ...g, period: SEASONS[i] }] : []));
  });
  return swarm ? [...groups, { method: 'grass', variant: 'swarm', mons: [swarm] }] : groups;
}

/** Sin `version`, o si no se ha encontrado lo suyo, no se sabe qué mapa es el del jugador ni qué enjambres hay, pero sí se puede buscar. */
export function wildEncounters(ctx: SessionContext, rom: RomReader, version: VersionData | undefined): WildEncounters {
  const t = texts[ctx.locale];
  const store = romStore(rom);
  const load = reader(store, async () => {
    await version?.ready;
    return new Map(version?.outbreaks);
  });
  const known = perMap(async (map) => {
    const zone = (await openZones(store))?.(map);
    return zone ? load(map, zone) : null;
  });
  return {
    here() {
      if (!version || version.missing) return unavailable(t.cannotRead);
      const view = ctx.memory();
      if (!view) return unavailable(t.noMemory);
      const map = mapAt(view, version);
      if (map === null) return unavailable(t.noMap);
      const wild = known(map);
      if (!wild) return unavailable(wild === null ? t.noWild : t.readingWild);
      const { tables, swarm } = wild;
      const data = follow(view, follow(view, version.gamePointer)! + program.data);
      const season = data === null ? undefined : view.bytes(data + program.season, 1)?.[0];
      if (season === undefined || season >= SEASONS.length) return unavailable(t.noSeason);
      const groups = tables[season % tables.length];
      const period = tables.every((t) => same(t, tables[0])) ? null : SEASONS[season];
      if (!swarm) return { period, groups };
      const save = saveAt(view, version);
      const today = save === null ? undefined : view.bytes(save + program.save.outbreak, 1)?.[0];
      const active = flagIn(view, version, program.outbreaks.flag) === true && today !== undefined && version.outbreaks[today]?.[0] === map;
      return {
        period,
        groups: [
          ...(active ? groups.map((g) => (g.method === 'grass' ? withSwarm(g, swarm) : g)) : groups),
          { method: 'grass', variant: 'swarm', active, mons: [swarm] },
        ],
      };
    },
    all: () =>
      store.once('todos los salvajes', async () => {
        const zones = await openZones(store);
        if (!zones || !(await store.file(program.archives.encounters, 0))) return null;
        const maps = await Promise.all(Array.from({ length: program.maps }, (_, map) => load(map, zones(map)!)));
        return maps.flatMap((wild, mapId): WildArea[] => {
          const groups = wild ? anytime(wild) : [];
          return groups.length ? [{ mapId, groups }] : [];
        });
      }),
  };
}
