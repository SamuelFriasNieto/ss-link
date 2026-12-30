// Los salvajes de todos los mapas (`WILD_ENCOUNTERS.all`, ADR 0060), de las tablas de la ROM: la cabecera de cada mapa dice
// cuál es la suya. La forma de cada tabla es la misma que carga el juego, así que la leen los mismos lectores que `here()`.
import type { RomReader } from '@ss-link/core';
import type { WildArea, WildAreaGroup, WildHere, WildMon } from '@ss-link/family-pokemon';
import { openNarc, romFiles } from '@ss-link/system-nds';
import type { Program, WildSpecial } from '../game';
import { mapHeaders } from '../text/places';
import { type DayPeriod, readEncounters } from './encounters';
import { loadHeldItems } from './items';
import { DAILY_SLOTS, NOTHING_SPECIAL, readSinnohEncounters, SINNOH, type Special } from './sinnoh-table';
import { type DailyLists, dailyOptions, loadDailyLists } from './special';

/** Dónde lleva la cabecera de un mapa (`MapHeader` de pret) el número de su tabla, y el que dice que no tiene. */
const TABLE_OF_MAP = { johto: { column: 0x00, wide: false, none: 0xff }, sinnoh: { column: 0x0e, wide: true, none: 0xffff } } as const;

/** Una hora de cada franja. */
const HOURS: [DayPeriod, number][] = [
  ['morning', 4],
  ['day', 10],
  ['night', 20],
];

/** La tabla de cada mapa, tal como la carga el juego (null: no tiene, o es de relleno); null si la ROM no las tiene donde debe. */
export async function openTables(
  rom: RomReader,
  { archives, maps, wildTable, fillerMaps }: Pick<Program, 'archives' | 'maps' | 'wildTable' | 'fillerMaps'>,
): Promise<((map: number) => Promise<Uint8Array | null>) | null> {
  if (!archives || maps === undefined) return null;
  const file = (await romFiles(rom)).open(archives.encounters);
  const tables = file && (await openNarc(file));
  const headers = tables && (await mapHeaders(rom, maps));
  if (!headers) return null;
  const { column, wide, none } = TABLE_OF_MAP[wildTable as keyof typeof TABLE_OF_MAP];
  return async (map) => {
    if (map >= maps || fillerMaps?.includes(map)) return null;
    const n = wide ? headers.u16(map, column) : headers.u8(map, column);
    return n === none ? null : tables.file(n);
  };
}

/** Las mismas tablas de una en una, leídas la primera vez que se piden: null mientras tanto, o si no la hay. */
export function romTables(rom: RomReader, game: Program): (map: number) => Uint8Array | null {
  let opened: ReturnType<typeof openTables> | null = null;
  const known = new Map<number, Uint8Array | null>();
  return (map) => {
    if (!known.has(map)) {
      known.set(map, null);
      (opened ??= openTables(rom, game))
        .then(async (tableOf) => known.set(map, (await tableOf?.(map)) ?? null))
        .catch(() => {
          // Un fallo de lectura no dice que no la haya: se vuelve a pedir.
          opened = null;
          known.delete(map);
        });
    }
    return known.get(map) ?? null;
  };
}

/** Los de todos los mapas donde sale alguno, por número de mapa; null si la ROM no tiene las tablas donde debe. */
export async function loadAllEncounters(rom: RomReader, { archives, maps, wildTable, wildSpecial, fillerMaps }: Program): Promise<WildArea[] | null> {
  if (!archives || maps === undefined) return null;
  const tableOf = await openTables(rom, { archives, maps, wildTable, fillerMaps });
  if (!tableOf) return null;
  // Todo a la vez: una detrás de otra, cada lectura esperaría a que el motor acabe su fotograma.
  const [files, lists, items] = await Promise.all([
    Promise.all(Array.from({ length: maps }, (_, map) => tableOf(map))),
    wildSpecial ? loadDailyLists(rom, wildSpecial) : null,
    loadHeldItems(rom, archives.personal),
  ]);
  const areas: WildArea[] = [];
  files.forEach((table, mapId) => {
    const groups = table && (wildTable === 'sinnoh' ? sinnohGroups(table, mapId, wildSpecial, lists) : byPeriod((hour) => readEncounters(table, hour)));
    if (!groups?.length) return;
    for (const mon of groups.flatMap((g) => g.mons)) mon.items = items?.get(mon.species) ?? [];
    areas.push({ mapId, groups });
  });
  return areas;
}

/** Los grupos de una tabla en cualquier momento: si la hierba cambia con la franja, uno por franja. Null si no cuadra. */
function byPeriod(read: (hour: number) => WildHere | null): WildAreaGroup[] | null {
  const [first, ...rest] = HOURS.map(([period, hour]) => ({ period, here: read(hour) }));
  if (!first.here || rest.some((r) => !r.here)) return null;
  const now = ({ here }: typeof first) => here!.groups.filter((g) => g.method === 'grass' && !g.variant);
  const others = first.here.groups.filter((g) => g.method !== 'grass' || g.variant);
  const grass = first.here.period === null ? now(first) : [first, ...rest].flatMap((r) => now(r).map((g) => ({ ...g, period: r.period })));
  // Si una variante está pasando hoy no tiene sentido aquí: es la tabla entera, no lo que hay ahora.
  return [...grass, ...others].map((group: WildAreaGroup & { active?: boolean }) => {
    const { ...anytime } = group;
    delete anytime.active;
    return anytime;
  });
}

/** Los de Sinnoh: el enjambre, solo donde el juego lo pone, y los Pokémon del día, todos los que pueden tocar en ese mapa. */
function sinnohGroups(loaded: Uint8Array, map: number, data: WildSpecial | undefined, lists: DailyLists | null): WildAreaGroup[] | null {
  // En el Gran Pantano siempre hay Pokémon del día: lo que trae la tabla en sus huecos no sale nunca (especie 0, hueco vacío).
  const table = loaded.slice();
  if (data?.marshMaps.includes(map)) for (const slot of DAILY_SLOTS) table.fill(0, SINNOH.land + slot * 8 + 4, SINNOH.land + slot * 8 + 8);
  const read = (special: Special) => byPeriod((hour) => readSinnohEncounters(table, hour, special));
  const groups = read(NOTHING_SPECIAL)?.filter((g) => g.variant !== 'swarm' || data?.swarmMaps.includes(map));
  if (!groups || !data || !lists) return groups ?? null;
  const daily = new Map<number, WildMon>();
  for (const option of dailyOptions(data, map, lists)) {
    for (const mon of read({ swarm: false, daily: option })?.find((g) => g.variant === 'daily')?.mons ?? []) {
      const seen = daily.get(mon.species);
      daily.set(
        mon.species,
        seen ? { ...mon, min: Math.min(seen.min, mon.min), max: Math.max(seen.max, mon.max), chance: Math.max(seen.chance, mon.chance) } : mon,
      );
    }
  }
  return daily.size ? [...groups, { method: 'grass', variant: 'daily', mons: [...daily.values()] }] : groups;
}
