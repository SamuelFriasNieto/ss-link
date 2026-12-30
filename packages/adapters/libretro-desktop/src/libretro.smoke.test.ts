import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { MELONDS } from './core-profiles';
import { LibretroCore } from './libretro';

const DLL = join(__dirname, '..', '..', '..', '..', 'cores', MELONDS.file);

test.skipIf(!existsSync(DLL))('carga el núcleo melonDS DS y lee su información', () => {
  const tmp = mkdtempSync(join(tmpdir(), 'sslink-'));
  try {
    const core = new LibretroCore(
      DLL,
      { system: tmp, save: tmp },
      {
        video: () => {},
        audio: () => {},
        input: () => 0,
      },
    );
    const info = core.systemInfo();
    expect(info.name).toMatch(/melonDS/i);
    expect(typeof info.needFullpath).toBe('boolean');
    core.unload();
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});
