// MAP_ITEMS (ADR 0067). Qué hay en cada mapa está en la ROM (`tables.ts`), y se lee una vez por mapa; de la partida salen las
// marcas de lo que ya se ha cogido y cómo está cada árbol de bayas. Solo lee.
import { isUnavailable, unavailable } from '@ss-link/core';
import type { MapItem, MapItems } from '@ss-link/family-pokemon';
import type { Cartridge } from '../cartridge';
import { cartridge as header, program } from '../game';
import { type Game, inBlock, positionReader, steady } from '../readers';
import { readMap, readWorld, type RomTree } from './tables';

type MapData = Awaited<ReturnType<typeof readMap>>;
const { berry: firstBerry, berries } = header.items;

/** Null si ahí no hay nada, ni lo había al empezar. */
function berryOf({ tree, x, y, berry: first }: RomTree, trees: DataView): MapItem | null {
  const { row, stage, ripe, yield: count, count: most } = program.items.trees;
  if (tree >= most) return null;
  const at = tree * row;
  // Al cogerlas queda la tierra vacía: entonces, la que daba el árbol al empezar.
  const berry = trees.getUint8(at) || first;
  if (!berry || berry > berries) return null;
  const isRipe = trees.getUint8(at) !== 0 && (trees.getUint8(at + stage) & 0x7f) === ripe;
  return { kind: 'berry', item: firstBerry + berry - 1, count: isRipe ? trees.getUint8(at + count) : 1, x, y, taken: !isRipe };
}

export function mapItems(game: Game, rom: Cartridge): MapItems {
  /** Lo de la ROM de cada mapa pedido: undefined mientras se lee, null si no se puede. */
  const known = new Map<number, MapData | undefined>();
  const load = async (map: number) => {
    known.set(map, undefined);
    const world = await rom.once('eventos', () => readWorld(rom));
    // Un fallo de lectura no dice que no los haya: se vuelve a pedir.
    if (world)
      await readMap(rom, world, map).then(
        (data) => known.set(map, data),
        () => known.delete(map),
      );
    else known.delete(map);
  };
  const position = positionReader(game);
  const { flags, trees } = program.items;
  const readSave = steady(game, () => {
    const marks = inBlock(game, game.version.saveBlock1, flags.at, flags.size);
    const plants = inBlock(game, game.version.saveBlock1, trees.at, trees.count * trees.row);
    return marks && plants ? { marks, plants } : unavailable(game.texts.cannotRead);
  });
  return {
    here() {
      const at = position.read();
      if (isUnavailable(at)) return at;
      const save = readSave();
      if (isUnavailable(save)) return save;
      if (!known.has(at.mapId)) void load(at.mapId);
      const data = known.get(at.mapId);
      if (!data) return unavailable(data === null ? game.texts.noItems : game.texts.readingItems);
      const isSet = (flag: number) => flag >> 3 < flags.size && (save.marks.getUint8(flag >> 3) & (1 << (flag & 7))) !== 0;
      return [
        ...data.items.map(({ kind, item, count, x, y, flags }): MapItem => ({ kind, item, count, x, y, taken: flags.some(isSet) })),
        ...data.trees.flatMap((tree) => berryOf(tree, save.plants) ?? []),
      ];
    },
  };
}
