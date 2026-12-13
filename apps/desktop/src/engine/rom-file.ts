// El puerto ROM en escritorio (ADR 0035): lee del archivo cada trozo que se pide, sin otra copia entera en memoria.
import type { RomReader } from '@ss-link/core';
import { open } from 'node:fs/promises';

export function romFile(path: string): RomReader {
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
  };
}
