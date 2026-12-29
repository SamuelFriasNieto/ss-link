import type { RomFile } from './ports';
import { sha1Hex } from './sha1';

/** Una ROM que ya está entera en memoria, para identificarla: los tests y las herramientas. La app la lee del archivo. */
export function romBytes(bytes: Uint8Array): RomFile {
  return {
    read: async (offset, length) => bytes.slice(offset, offset + length),
    sha1: () => sha1Hex(bytes),
  };
}
