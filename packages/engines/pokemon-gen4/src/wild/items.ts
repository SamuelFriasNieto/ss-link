// Los objetos que puede llevar un salvaje, de los datos de cada especie en la ROM (`archives.personal` de su programa, `BASE_STATS` de pret), como los
// lee el juego al crearlo: el de `item1` con un 50 %, el de `item2` con un 5 % y, si son el mismo, siempre.
import type { RomReader } from '@ss-link/core';
import { MAX_SPECIES, type WildItem } from '@ss-link/family-pokemon';
import { openNarc, romFiles } from '@ss-link/system-nds';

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

/** Los de todas las especies que llevan alguno, del paquete `personal`; null si la ROM no tiene los datos donde debe. */
export async function loadHeldItems(rom: RomReader, personal: string): Promise<ReadonlyMap<number, WildItem[]> | null> {
  const file = (await romFiles(rom)).open(personal);
  const archive = file && (await openNarc(file));
  if (!archive) return null;
  const items = new Map<number, WildItem[]>();
  // Todas a la vez: una detrás de otra, cada lectura esperaría a que el motor acabe su fotograma.
  const files = await Promise.all(Array.from({ length: MAX_SPECIES }, (_, i) => archive.file(i + 1)));
  files.forEach((data, i) => {
    const held = data ? parseHeldItems(data) : [];
    if (held.length) items.set(i + 1, held);
  });
  return items;
}
