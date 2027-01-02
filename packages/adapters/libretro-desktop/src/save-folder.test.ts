// Con el núcleo de GBA, que no crea la carpeta por su cuenta: melonDS DS sí, y con él este test pasaría siempre.
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { LibretroCore } from './libretro';

const DLL = join(__dirname, '..', '..', '..', '..', 'cores', 'mgba_libretro.dll');

test.skipIf(!existsSync(DLL))('al abrir un núcleo se crea la carpeta de partidas: sin ella, Azahar guardaría en otro sitio (#588)', () => {
  const dir = mkdtempSync(join(tmpdir(), 'sslink-carpeta-'));
  const save = join(dir, 'datos', 'saves');
  const core = new LibretroCore(DLL, { system: dir, save }, { video: () => {}, audio: () => {}, input: () => 0 });
  try {
    expect(existsSync(save)).toBe(true);
  } finally {
    core.unload();
    rmSync(dir, { recursive: true, force: true });
  }
});
