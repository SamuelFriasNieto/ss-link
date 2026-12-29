// La ROM en escritorio: el puerto ROM (ADR 0035) y lo que hace falta para identificarla (ADR 0072). Lee del archivo cada
// trozo que se pide, sin otra copia entera en memoria.
import type { RomFile } from '@ss-link/core';
import { createHash } from 'node:crypto';
import { open } from 'node:fs/promises';

/** De cuánto en cuánto se lee el archivo para su huella. */
export const HASH_CHUNK = 8 << 20;

export function romFile(path: string): RomFile {
  return {
    async read(offset, length) {
      const file = await open(path, 'r');
      try {
        const bytes = new Uint8Array(length);
        const { bytesRead } = await file.read(bytes, 0, length, offset);
        return bytes.subarray(0, bytesRead);
      } finally {
        await file.close();
      }
    },
    async sha1() {
      const file = await open(path, 'r');
      try {
        const hash = createHash('sha1');
        const chunk = new Uint8Array(HASH_CHUNK);
        for (;;) {
          const { bytesRead } = await file.read(chunk, 0, chunk.length, null); // null: sigue donde se quedó
          if (bytesRead === 0) return hash.digest('hex');
          hash.update(chunk.subarray(0, bytesRead));
        }
      } finally {
        await file.close();
      }
    },
  };
}
