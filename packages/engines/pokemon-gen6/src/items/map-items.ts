// MAP_ITEMS (ADR 0067): los objetos del mapa actual, en el suelo, ocultos y regalados. Qué hay y dónde sale de la ROM (de los
// ocultos, dónde están lo dice el programa), una vez por mapa; si ya se han cogido, de las marcas de la partida. Solo lee.
import { type RomReader, unavailable } from '@ss-link/core';
import type { MapItem, MapItems } from '@ss-link/family-pokemon';
import { mapCharacters, mapSigns, openMapFile } from '../map-file';
import { bytes, flagReader, type Game, whereIs } from '../readers';
import { perMap, type RomStore, romStore } from '../rom-files';
import { openScript } from '../script';
import type { GameVersion } from '../versions';
import { type Gift, giftsIn, giversIn } from './gifts';

type Given = Pick<MapItem, 'item' | 'count'>;
type Spot = Pick<MapItem, 'x' | 'y'>;
/** `flags`: se tiene en cuanto esté puesta alguna. `scripts`: los que dan un regalo. */
type RomItem = Omit<MapItem, 'taken'> & { flags: number[]; scripts?: readonly number[] };

/** El mismo, por dos caminos del guion que lo da, es uno solo, aunque cada camino ponga su marca. */
function merge(items: readonly RomItem[]): RomItem[] {
  const merged: RomItem[] = [];
  for (const item of items) {
    const sameOne = (o: RomItem) => !!o.scripts?.some((s) => item.scripts?.includes(s)) || o.flags.some((f) => item.flags.includes(f));
    const same = merged.find((o) => o.kind === item.kind && o.item === item.item && sameOne(o));
    if (!same) merged.push({ ...item });
    else {
      same.flags = [...new Set([...same.flags, ...item.flags])];
      if (same.x === null) [same.x, same.y] = [item.x, item.y];
    }
  }
  return merged;
}

/** Lo que da un guion común de objetos: en sus datos va uno detrás de otro, cada uno con su número. */
function commonItems(file: Uint8Array | null, { mapItems: data, archives }: GameVersion): Map<number, Given> | null {
  const cells = file && openScript(file)?.data.subarray(data.common.firstCell);
  if (!cells) return null;
  const items = new Map<number, Given>();
  for (let i = 0; i + 2 < cells.length; i += 3) {
    const [item, count, n] = cells.subarray(i, i + 3);
    if (item > 0 && item < archives.texts.item.count && count > 0 && !items.has(n)) items.set(n, { item, count });
  }
  return items;
}

/** Las megapiedras que brillan: el guion común tiene una rama para cada una, con el objeto, la marca que esconde el brillo y la de haberla cogido. */
function shiningStones(file: Uint8Array | null): Map<number, { item: number; flag: number }> | null {
  const script = file && openScript(file);
  if (!script) return null;
  const givers = new Set(giversIn(script).map((f) => f.start));
  const stones = new Map<number, { item: number; flag: number }>();
  for (const { target, args } of script.functions.flatMap((f) => f.calls)) {
    const [item, hides, flag] = args;
    if (target !== undefined && givers.has(target) && typeof item === 'number' && typeof hides === 'number' && typeof flag === 'number')
      stones.set(hides, { item, flag });
  }
  return stones;
}

/** Dónde está cada oculto, según el programa; null si no es la lista. */
function hiddenSpots(raw: Uint8Array, { mapItems: data, archives }: GameVersion) {
  const view = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
  const { count, size, fields } = data.hidden;
  const spots = Array.from({ length: count }, (_, i) => {
    const u16 = (at: number) => view.getUint16(i * size + at, true);
    return { item: fields.item === null ? null : u16(fields.item), flag: u16(fields.flag), x: u16(fields.x), y: u16(fields.y), map: u16(fields.map) };
  });
  return spots.every(({ flag, map }, i) => flag === i + 1 && map < archives.maps.count) ? spots : null;
}

/** Lo que vale para todos los mapas: los guiones comunes, y las marcas que esconden a algún personaje, en cualquiera de ellos. */
async function openItems(store: RomStore, version: GameVersion) {
  const { maps } = version.archives;
  const { archive, ground: onGround, hidden: inHidden, stones: shining } = version.mapItems.common;
  const everyone = async (map: number) => {
    const packed = await store.file(maps.archive, map);
    const file = packed && openMapFile(packed);
    return file && mapCharacters(file);
  };
  const common = async (n: number | null) => (n === null ? new Map<number, Given>() : commonItems(await store.file(archive, n), version));
  const [ground, hidden, stones, people] = await Promise.all([
    common(onGround),
    common(inHidden),
    shining ? store.file(archive, shining.file).then(shiningStones) : new Map<number, never>(),
    Promise.all(Array.from({ length: maps.count }, (_, map) => everyone(map))),
  ]);
  if (!ground || !hidden || !stones || people.includes(null)) return null; // mejor no decir nada que decir que no hay objetos
  return { ground, hidden, stones, hides: new Set(people.flatMap((all) => all!.map((c) => c.flag))) };
}

export function mapItems(game: Game, rom: RomReader): MapItems {
  const { version } = game;
  const { archives, mapItems: data, hiddenItems } = version;
  const MAPS = archives.maps;
  const store = romStore(rom);
  let opened: ReturnType<typeof openItems> | null = null;
  const known = perMap(async (map): Promise<RomItem[] | null> => {
    const opening = (opened ??= openItems(store, version));
    // Un fallo de lectura no dice que no los haya: se vuelve a abrir.
    opening.catch(() => (opened = null));
    const [all, packed] = await Promise.all([opening, map < MAPS.count ? store.file(MAPS.archive, map) : null]);
    const list = hiddenItems && bytes(game, hiddenItems, data.hidden.count * data.hidden.size);
    if (!list) throw new Error('La lista de los ocultos no está en la memoria'); // se vuelve a intentar
    const file = packed && openMapFile(packed);
    const [characters, signs, spots] = [file && mapCharacters(file), file && mapSigns(file), hiddenSpots(list, version)];
    const gifts = all && file && giftsIn(file.scripts, all.hides, version);
    if (!all || !characters || !signs || !spots || !gifts) return null;

    const ground = characters.flatMap(({ script, flag, x, y }): RomItem[] => {
      const given = all.ground.get(script - data.common.groundScripts);
      return given ? [{ kind: 'ball', ...given, x, y, flags: [flag] }] : [];
    });
    const shining = characters.flatMap(({ script, flag: hides, x, y }): RomItem[] => {
      const stone = script === data.common.stones?.script ? all.stones.get(hides) : undefined;
      // La que esconde el brillo no dice nada: la llevan puesta también las que aún no han salido.
      return stone ? [{ kind: 'ball', item: stone.item, count: 1, x, y, flags: [stone.flag] }] : [];
    });
    const buried = spots.flatMap(({ map: where, item, flag, x, y }): RomItem[] => {
      const given = where !== map ? undefined : item === null ? all.hidden.get(flag) : { item, count: 1 };
      return given ? [{ kind: 'hidden', ...given, x, y, flags: [data.flags.hidden + flag] }] : [];
    });
    const given = gifts.map(({ item, count, flag, scripts }: Gift): RomItem => {
      const from = characters.find((c) => scripts.includes(c.script));
      const { x, y }: Spot = from ?? signs.find((s) => scripts.includes(s.script)) ?? { x: null, y: null };
      return { kind: from?.model === data.megaStoneModel ? 'ball' : 'gift', item, count, x, y, flags: [flag], scripts };
    });
    return merge([...ground, ...shining, ...buried, ...given]);
  });
  const t = game.texts;
  return {
    here() {
      const now = whereIs(game);
      if (now === 'title') return unavailable(t.notStarted);
      if (!now || now === 'lost') return unavailable(t.noMap);
      const items = known(now.mapId);
      if (!items) return unavailable(items === null ? t.noItems : t.readingItems);
      const has = flagReader(game);
      if (!has) return unavailable(t.cannotRead);
      return items.map(({ kind, item, count, x, y, flags }) => ({ kind, item, count, taken: flags.some(has), x, y }));
    },
  };
}
