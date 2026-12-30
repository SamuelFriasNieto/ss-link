// El archivo de la partida (`main`): bloques sueltos y, al final, una tabla con el tamaño, el número y la suma de cada uno. No
// lleva copia de respaldo: si una suma no cuadra, ese bloque no vale.
import { crc16 } from '@ss-link/family-pokemon';
import { saveFile } from './game';

export interface SaveBlock {
  id: number;
  at: number;
  size: number;
}

const { size, magic, table, entrySize } = saveFile;
const viewOf = (file: Uint8Array) => new DataView(file.buffer, file.byteOffset, file.byteLength);
const entryOf = (block: SaveBlock) => table + 4 + block.id * entrySize;
const sum = (file: Uint8Array, { at, size: length }: SaveBlock) => crc16(file.subarray(at, at + length));

/** ¿Es una partida de X e Y, y están enteros esos bloques? */
export function hasBlocks(file: Uint8Array, blocks: readonly SaveBlock[]): boolean {
  if (file.length !== size) return false;
  const v = viewOf(file);
  return (
    v.getUint32(table, true) === magic &&
    blocks.every((block) => {
      const entry = entryOf(block);
      return v.getUint32(entry, true) === block.size && v.getUint16(entry + 4, true) === block.id && v.getUint16(entry + 6, true) === sum(file, block);
    })
  );
}

/** Apunta la suma de un bloque que se ha cambiado. */
export const sealBlock = (file: Uint8Array, block: SaveBlock): void => viewOf(file).setUint16(entryOf(block) + 6, sum(file, block), true);
