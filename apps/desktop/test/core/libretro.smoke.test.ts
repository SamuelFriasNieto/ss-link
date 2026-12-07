import { existsSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { LibretroCore } from '../../src/core/libretro';

const DLL = join(__dirname, '..', '..', '..', '..', 'cores', 'melondsds_libretro.dll');

test.skipIf(!existsSync(DLL))('carga el núcleo melonDS DS y lee su información', () => {
  const tmp = mkdtempSync(join(tmpdir(), 'sslink-'));
  const core = new LibretroCore(DLL, { system: tmp, save: tmp }, {
    video: () => {},
    audio: () => {},
    input: () => 0,
  });
  const info = core.systemInfo();
  expect(info.name).toMatch(/melonDS/i);
  expect(typeof info.needFullpath).toBe('boolean');
  core.unload();
});
