// Los objetos que puede llevar un salvaje, de los datos de cada especie en la ROM (`a/0/0/2`, `BASE_STATS` de pret), como los
// lee el juego al crearlo: el de `item1` con un 50 %, el de `item2` con un 5 % y, si son el mismo, siempre.
import { ROM_PATHS } from '../tables';
import type { RomReader } from '@ss-link/core';
import { MAX_SPECIES, type WildItem } from '@ss-link/family-pokemon';
import { openNarc, romFiles } from '@ss-link/system-nds';

const PERSONAL = ROM_PATHS.personal;
const ITEM_COMMON = 12;
const ITEM_RARE = 14;

export function parseHeldItems(personal: Uint8Array): WildItem[] {
  if (personal.length < ITEM_RARE + 2) return [];
  const dv = new DataView(personal.buffer, personal.byteOffset, personal.byteLength);
  const common = dv.getUint16(ITEM_COMMON, true);
  const rare = dv.getUint16(ITEM_RARE, true);
  if (common && common === rare) return [{ item: common, chance: 100 }];
  return [
    ...(common ? [{ item: common, chance: 50 }] : []),
    ...(rare ? [{ item: rare, chance: 5 }] : []),
  ];
}

/** Los de todas las especies que llevan alguno; null si la ROM no tiene los datos donde debe. */
export async function loadHeldItems(rom: RomReader): Promise<ReadonlyMap<number, WildItem[]> | null> {
  const file = (await romFiles(rom)).open(PERSONAL);
  const archive = file && (await openNarc(file));
  if (!archive) return null;
  const items = new Map<number, WildItem[]>();
  for (let species = 1; species <= MAX_SPECIES; species++) {
    const personal = await archive.file(species);
    const held = personal ? parseHeldItems(personal) : [];
    if (held.length) items.set(species, held);
  }
  return items;
}
