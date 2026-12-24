// Qué objeto es cada oculto: una tabla del código principal, de 8 bytes por entrada (`HiddenItemData` de pret). Va sin orden y
// en cada versión está en un sitio, así que se encuentra por su forma: la racha más larga de entradas que cuadran.
import { MemoryView } from '@ss-link/core';

const ENTRY = { size: 8, item: 0, count: 2, index: 6 };
/** Hay unas 230: menos que esto no es la tabla. */
const AT_LEAST = 64;
const MAX_INDEX = 800;

export interface HiddenItem {
  item: number;
  count: number;
}

/** Los ocultos por su número, el de su guion y su marca; null si el código no tiene la tabla. */
export function findHiddenItems(code: Uint8Array, lastItem: number): ReadonlyMap<number, HiddenItem> | null {
  const view = new MemoryView({ name: 'arm9', base: 0, size: code.length }, code);
  const read = (at: number) => ({ item: view.u16(at + ENTRY.item)!, count: code[at + ENTRY.count], index: view.u16(at + ENTRY.index)! });
  let best = { at: 0, length: 0 };
  for (let start = 0; start < ENTRY.size; start += 2) {
    let length = 0;
    for (let at = start; at + ENTRY.size <= code.length; at += ENTRY.size) {
      const { item, count, index } = read(at);
      length = item > 0 && item <= lastItem && count > 0 && count <= 99 && index < MAX_INDEX ? length + 1 : 0;
      if (length > best.length) best = { at: at - (length - 1) * ENTRY.size, length };
    }
  }
  if (best.length < AT_LEAST) return null;
  const items = new Map<number, HiddenItem>();
  for (let i = 0; i < best.length; i++) {
    const { item, count, index } = read(best.at + i * ENTRY.size);
    // Lo que haya detrás de la tabla puede cuadrar por casualidad: no pisa a los de verdad.
    if (!items.has(index)) items.set(index, { item, count });
  }
  return items;
}
