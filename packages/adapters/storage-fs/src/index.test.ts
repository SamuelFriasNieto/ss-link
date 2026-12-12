import { existsSync, mkdtempSync, readFileSync, rmSync, utimesSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as realFs from 'node:fs/promises';
import { afterEach, describe, expect, test } from 'vitest';
import { FsStorage } from './index';

const roots: string[] = [];
afterEach(() => {
  for (const r of roots.splice(0)) rmSync(r, { recursive: true, force: true });
});
const root = () => {
  const dir = mkdtempSync(join(tmpdir(), 'sslink-storage-'));
  roots.push(dir);
  return dir;
};

describe('FsStorage', () => {
  test('lo que se guarda se puede leer, también en subcarpetas que no existían', async () => {
    const dir = root();
    const s = new FsStorage(dir);
    await s.put('saves/juego.sav', Uint8Array.of(1, 2, 3));
    expect(await s.get('saves/juego.sav')).toEqual(Uint8Array.of(1, 2, 3));
    expect(readFileSync(join(dir, 'saves', 'juego.sav'))).toEqual(Buffer.from([1, 2, 3]));
  });

  test('una clave que no existe da null', async () => {
    expect(await new FsStorage(root()).get('saves/nada.sav')).toBeNull();
  });

  test('la escritura es atómica: no deja el archivo temporal', async () => {
    const dir = root();
    await new FsStorage(dir).put('a.bin', Uint8Array.of(9));
    expect(existsSync(join(dir, 'a.bin.tmp'))).toBe(false);
  });

  test('la escritura es atómica: escribe en un temporal y luego lo renombra sobre el archivo', async () => {
    const dir = root();
    const calls: string[] = [];
    const fs = {
      writeFile: async (path: string, data: Uint8Array) => {
        calls.push(`write ${path.slice(dir.length + 1)}`);
        await realFs.writeFile(path, data);
      },
      rename: async (from: string, to: string) => {
        calls.push(`rename ${from.slice(dir.length + 1)} -> ${to.slice(dir.length + 1)}`);
        await realFs.rename(from, to);
      },
    };
    await new FsStorage(dir, fs).put('saves/x.sav', Uint8Array.of(1));
    expect(calls).toEqual([`write ${join('saves', 'x.sav.tmp')}`, `rename ${join('saves', 'x.sav.tmp')} -> ${join('saves', 'x.sav')}`]);
  });

  test('si la escritura falla, la partida anterior queda intacta', async () => {
    const dir = root();
    const ok = new FsStorage(dir);
    await ok.put('saves/x.sav', Uint8Array.of(7, 7));
    const failing = new FsStorage(dir, {
      writeFile: async () => {
        throw new Error('disco lleno');
      },
      rename: realFs.rename,
    });
    await expect(failing.put('saves/x.sav', Uint8Array.of(0, 0))).rejects.toThrow(/disco lleno/);
    expect(await ok.get('saves/x.sav')).toEqual(Uint8Array.of(7, 7));
  });

  test('dice cuándo se escribió por última vez, aunque fuera en otra sesión; si no existe, null', async () => {
    const dir = root();
    const s = new FsStorage(dir);
    expect(await s.savedAt('saves/x.sav')).toBeNull();
    await s.put('saves/x.sav', Uint8Array.of(1));
    const when = new Date('2026-12-07T10:00:00Z');
    utimesSync(join(dir, 'saves', 'x.sav'), when, when);
    expect(await new FsStorage(dir).savedAt('saves/x.sav')).toBe(when.getTime());
  });

  test('una clave no puede salir de la carpeta raíz', async () => {
    const s = new FsStorage(root());
    await expect(s.savedAt('../fuera.bin')).rejects.toThrow(/fuera/);
    await expect(s.put('../fuera.bin', Uint8Array.of(1))).rejects.toThrow(/fuera/);
    await expect(s.get('saves/../../fuera.bin')).rejects.toThrow(/fuera/);
  });
});
