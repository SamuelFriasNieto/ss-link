// WILD_ENCOUNTERS (ADR 0060). Todo sale de la ROM; de la memoria, solo en qué mapa está el jugador.
import { type RomReader, unavailable } from '@ss-link/core';
import type { WildArea, WildEncounters, WildGroup, WildItem } from '@ss-link/family-pokemon';
import { ambushes } from '../game';
import { mapCharacters, openMapFile } from '../map-file';
import { type Game, whereIs } from '../readers';
import { perMap, romStore } from '../rom-files';
import { ambushGroups, trashGroups } from './special';
import { TABLES, tableGroups } from './table';

/** Lo que lleva un salvaje, en los datos de su especie: lo normal y lo raro. El tercer hueco está vacío en todas. */
const HELD = { at: 0x0c, common: 50, rare: 5 };

/** Como lo reparte el juego: si lo normal y lo raro son lo mismo, lo lleva siempre. */
function heldItems(data: Uint8Array | null): WildItem[] {
  if (!data || data.length < HELD.at + 4) return [];
  const [common, rare] = [0, 2].map((i) => data[HELD.at + i] | (data[HELD.at + i + 1] << 8));
  if (common === rare) return common ? [{ item: common, chance: 100 }] : [];
  return [
    { item: common, chance: HELD.common },
    { item: rare, chance: HELD.rare },
  ].filter((held) => held.item);
}

export function wildEncounters(game: Game, rom: RomReader): WildEncounters {
  const { archives, programId } = game.version;
  const store = romStore(rom);
  /** Los datos de cada especie, que sale en muchos mapas, se leen una vez. */
  const known = new Map<number, Promise<Uint8Array | null>>();
  const itemsOf = async (species: number) => {
    const data = known.get(species) ?? store.file(archives.personal, species);
    known.set(species, data);
    data.catch(() => known.delete(species));
    return heldItems(await data);
  };
  /** Null si no se pueden leer. */
  const load = async (map: number): Promise<WildGroup[] | null> => {
    const packed = map < archives.maps.count ? await store.file(archives.maps.archive, map) : null;
    const file = packed && openMapFile(packed);
    const [table, characters] = file ? [tableGroups(TABLES[programId], file), programId === 'xy' ? mapCharacters(file) : []] : [null, null];
    // Lo que no está en la tabla es de X e Y.
    const lurking = characters && (await ambushGroups(characters, () => store.part(ambushes.file, ambushes.at, ambushes.size * ambushes.count)));
    if (!table || !lurking) return null;
    const groups = [...table, ...lurking, ...(programId === 'xy' ? trashGroups(map) : [])];
    // Todas a la vez: una detrás de otra, cada lectura esperaría a que el motor acabe su fotograma.
    await Promise.all(groups.flatMap((g) => g.mons.map(async (mon) => (mon.items = await itemsOf(mon.species)))));
    return groups;
  };
  const read = perMap(load);
  const t = game.texts;
  return {
    here() {
      const now = whereIs(game);
      if (now === 'title') return unavailable(t.notStarted);
      if (!now || now === 'lost') return unavailable(t.noMap);
      const groups = read(now.mapId);
      return groups ? { period: null, groups } : unavailable(groups === null ? t.noWild : t.readingWild);
    },
    all: () =>
      store.once('todos los salvajes', async () => {
        const maps = await Promise.all(Array.from({ length: archives.maps.count }, (_, map) => load(map)));
        if (maps.every((groups) => !groups)) return null;
        return maps.flatMap((groups, mapId): WildArea[] => (groups?.length ? [{ mapId, groups }] : []));
      }),
  };
}
