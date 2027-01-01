// El archivo de la partida (`main`): bloques sueltos y, al final, una tabla con el tamaño, el número y la suma de cada uno. No
// lleva copia de respaldo: si una suma no cuadra, ese bloque no vale.
import { crc16 } from '@ss-link/family-pokemon';
import { saveFile as xySave } from './game';
import type { SaveFile } from './programs';

export interface SaveBlock {
  id: number;
  at: number;
  size: number;
}

const viewOf = (file: Uint8Array) => new DataView(file.buffer, file.byteOffset, file.byteLength);
const entryOf = ({ table, entrySize }: SaveFile, block: SaveBlock) => table + 4 + block.id * entrySize;
const sum = (file: Uint8Array, { at, size: length }: SaveBlock) => crc16(file.subarray(at, at + length));

/** ¿Es una partida de ese programa, y están enteros esos bloques? */
export function hasBlocks(file: Uint8Array, blocks: readonly SaveBlock[], layout: SaveFile = xySave): boolean {
  if (file.length !== layout.size) return false;
  const v = viewOf(file);
  return (
    v.getUint32(layout.table, true) === layout.magic &&
    blocks.every((block) => {
      const entry = entryOf(layout, block);
      return v.getUint32(entry, true) === block.size && v.getUint16(entry + 4, true) === block.id && v.getUint16(entry + 6, true) === sum(file, block);
    })
  );
}

/** Apunta la suma de un bloque que se ha cambiado, en una partida de X e Y. */
export const sealBlock = (file: Uint8Array, block: SaveBlock): void => viewOf(file).setUint16(entryOf(xySave, block) + 6, sum(file, block), true);
