// La ROM en escritorio: el puerto ROM (ADR 0035) y lo que hace falta para identificarla (ADR 0072). Lee del archivo cada
// trozo que se pide, sin otra copia entera en memoria.
import type { RomFile } from '@ss-link/core';
import { createHash } from 'node:crypto';
import { open, readFile, stat, writeFile } from 'node:fs/promises';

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

/** Desde qué tamaño se recuerda la huella: solo los juegos de 3DS, que tardan segundos en leerse enteros. */
export const REMEMBER_FROM = 512 << 20;

/**
 * Como `romFile`, pero apunta en `notes` la huella de los juegos grandes y no los vuelve a leer mientras el archivo tenga el mismo
 * tamaño y la misma fecha. Si no se puede leer o escribir `notes`, se calcula y ya está.
 */
export function rememberSha1(notes: string, from = REMEMBER_FROM): (path: string) => RomFile {
  return (path) => {
    const file = romFile(path);
    return {
      ...file,
      async sha1() {
        const { size, mtimeMs: modified } = await stat(path);
        if (size < from) return file.sha1();
        const known = await readNotes(notes);
        const mine = known[path];
        if (mine?.size === size && mine.modified === modified && /^[a-f0-9]{40}$/.test(mine.sha1)) return mine.sha1;
        const sha1 = await file.sha1();
        await writeFile(notes, JSON.stringify({ ...known, [path]: { size, modified, sha1 } })).catch(() => {});
        return sha1;
      },
    };
  };
}

async function readNotes(notes: string): Promise<Record<string, { size: number; modified: number; sha1: string } | undefined>> {
  try {
    return JSON.parse(String(await readFile(notes, 'utf8'))) ?? {};
  } catch {
    return {};
  }
}
