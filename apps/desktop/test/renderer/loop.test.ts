// @vitest-environment jsdom
import { existsSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { Input } from '../../src/renderer/input';
import { Emulator } from '../../src/renderer/loop';

const DLL = join(__dirname, '..', '..', '..', '..', 'cores', 'melondsds_libretro.dll');

// (No se usa una ROM falsa: melonDS DS se cae del todo con una, en vez de devolver error.)
test.skipIf(!existsSync(DLL))('si la ROM no carga, no queda un núcleo a medias', async () => {
  const tmp = mkdtempSync(join(tmpdir(), 'sslink-'));
  const canvas = document.createElement('canvas');
  const em = new Emulator(canvas, new Input(window as unknown as HTMLElement, canvas), { dll: DLL, system: tmp, saves: tmp });

  await expect(em.start(join(tmp, 'no-existe.nds'))).rejects.toThrow();
  expect(em.ram()).toBeNull();
  expect(em.romHeader()).toBeNull();
  expect(em.running).toBe(false);
}, 30000);
