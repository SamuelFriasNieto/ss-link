// Lo que cambia hoy los salvajes de un mapa de Platino y no está en su tabla: el enjambre y los Pokémon del día del Jardín
// Trofeo y del Gran Pantano. Sale de los encuentros especiales de la partida (`SpecialEncounter` de pret) y de unas listas
// de la ROM. Solo lee.
import type { RomReader } from '@ss-link/core';
import { openNarc, romFiles } from '@ss-link/system-nds';
import type { WildSpecial } from '../game';
import { NOTHING_SPECIAL, type Special } from './sinnoh-table';

export interface DailyLists {
  garden: number[];
  marsh: { national: number[]; local: number[] };
}

/** Los dos huecos del Jardín Trofeo: qué especie de su lista, o ninguna. */
const GARDEN_SLOTS = 2;
const GARDEN_SPECIES = 16;
/** El Gran Pantano saca de un solo número una especie de las 32 de la lista para cada zona: 5 bits cada una. */
const MARSH_SPECIES = 32;
const MARSH_BITS = 5;

export interface SpecialDeps {
  /** El principio del bloque de la partida, o null si no se sabe. */
  block: number | null;
  /** El mapa actual. */
  map: number;
  read(address: number, length: number): Uint8Array | null;
  /** Las listas de la ROM, o null si aún no se tienen. */
  lists: DailyLists | null;
}

/** Lo que no se pueda leer, o no cuadre, cuenta como que no pasa nada. */
export function readSpecial(data: WildSpecial, { block, map, read, lists }: SpecialDeps): Special {
  if (block === null) return NOTHING_SPECIAL;
  const view = (address: number, length: number) => {
    const bytes = read(address, length);
    return bytes?.length === length ? new DataView(bytes.buffer, bytes.byteOffset, length) : null;
  };
  const { pages, encounters, national } = data;
  /** Dónde está esa parte de la partida: el índice lleva su número, que se comprueba. */
  const part = (n: number): number | null => {
    const page = view(block + pages.at + n * pages.size, pages.size);
    return page && page.getUint32(0, true) === n ? block + pages.data + page.getUint32(pages.location, true) : null;
  };
  const at = part(encounters.part);
  if (at === null) return NOTHING_SPECIAL;

  const swarmDay = view(at + encounters.swarm, 4)?.getUint32(0, true);
  const swarm = swarmDay !== undefined && !!view(at + encounters.swarmEnabled, 1)?.getUint8(0) && data.swarmMaps[swarmDay % data.swarmMaps.length] === map;

  const dex = part(national.part);
  const hasNational = dex !== null && !!view(dex + national.at, 1)?.getUint8(0);
  const daily = (): Special['daily'] => {
    if (!lists) return null;
    const area = data.marshMaps.indexOf(map);
    if (area >= 0) {
      const marsh = view(at + encounters.marsh, 4)?.getUint32(0, true);
      if (marsh === undefined) return null;
      const species = (hasNational ? lists.marsh.national : lists.marsh.local)[(marsh >>> (MARSH_BITS * area)) % MARSH_SPECIES];
      return [species, species];
    }
    if (map !== data.gardenMap || !hasNational) return null;
    const slots = view(at + encounters.garden, GARDEN_SLOTS * 2);
    const species = Array.from({ length: GARDEN_SLOTS }, (_, i) => (slots && lists.garden[slots.getUint16(i * 2, true)]) ?? null);
    return species.some((s) => s !== null) ? species : null;
  };
  return { swarm, daily: daily() };
}

/**
 * Lo que puede tocar algún día en los huecos del día de ese mapa, cada opción como la de `Special.daily`. En el Jardín
 * Trofeo cada hueco lleva su Pokémon; en el Gran Pantano, los dos el mismo, de una lista u otra según la Pokédex Nacional.
 */
export function dailyOptions(data: WildSpecial, map: number, lists: DailyLists): (number | null)[][] {
  if (data.marshMaps.includes(map)) return [...new Set([...lists.marsh.local, ...lists.marsh.national])].map((species) => [species, species]);
  if (map === data.gardenMap)
    return [...new Set(lists.garden)].flatMap((species) => [
      [species, null],
      [null, species],
    ]);
  return [];
}

/** Las listas de los Pokémon del día; null si la ROM no las tiene donde debe. */
export async function loadDailyLists(rom: RomReader, { archive, lists }: Pick<WildSpecial, 'archive' | 'lists'>): Promise<DailyLists | null> {
  const file = (await romFiles(rom)).open(archive);
  const narc = file && (await openNarc(file));
  if (!narc) return null;
  const list = async (n: number, length: number) => {
    const bytes = await narc.file(n);
    if (bytes?.length !== length * 4) return null;
    const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    return Array.from({ length }, (_, i) => dv.getUint32(i * 4, true));
  };
  const [garden, national, local] = [
    await list(lists.garden, GARDEN_SPECIES),
    await list(lists.marshNational, MARSH_SPECIES),
    await list(lists.marshLocal, MARSH_SPECIES),
  ];
  return garden && national && local ? { garden, marsh: { national, local } } : null;
}
