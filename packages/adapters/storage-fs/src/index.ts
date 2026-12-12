import type { Storage } from '@ss-link/core';
import { existsSync } from 'node:fs';
import * as fsp from 'node:fs/promises';
import { dirname, relative, resolve } from 'node:path';

/** Puerto Storage en una carpeta del disco. Las claves son rutas relativas (`saves/juego.sav`). */
/** Las dos operaciones de disco de la escritura atómica (inyectables para los tests). */
export interface WriteOps {
  writeFile(path: string, data: Uint8Array): Promise<void>;
  rename(from: string, to: string): Promise<void>;
}

export class FsStorage implements Storage {
  constructor(
    private readonly root: string,
    private readonly ops: WriteOps = { writeFile: fsp.writeFile, rename: fsp.rename },
  ) {}

  private path(key: string): string {
    const full = resolve(this.root, key);
    const rel = relative(resolve(this.root), full);
    if (rel.startsWith('..') || resolve(rel) === rel) throw new Error(`La clave "${key}" queda fuera de la carpeta de datos`);
    return full;
  }

  async get(key: string): Promise<Uint8Array | null> {
    const path = this.path(key);
    return existsSync(path) ? new Uint8Array(await fsp.readFile(path)) : null;
  }

  async savedAt(key: string): Promise<number | null> {
    const path = this.path(key);
    return existsSync(path) ? Math.round((await fsp.stat(path)).mtimeMs) : null;
  }

  /** Escritura atómica: archivo temporal y renombrar, para no dejar nunca una partida a medias. */
  async put(key: string, data: Uint8Array): Promise<void> {
    const path = this.path(key);
    await fsp.mkdir(dirname(path), { recursive: true });
    const tmp = `${path}.tmp`;
    await this.ops.writeFile(tmp, data);
    await this.ops.rename(tmp, path);
  }
}
