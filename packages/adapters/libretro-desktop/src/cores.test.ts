import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { AZAHAR, MELONDS, MGBA } from './core-profiles';
import { coreFile, openEmulator } from './cores';

const CORES = join(__dirname, '..', '..', '..', '..', 'cores');
const MAC = process.platform === 'darwin';

test('cada consola tiene su núcleo, y sin uno se dice', () => {
  const extension = MAC ? 'dylib' : 'dll';
  expect(coreFile('nds')).toBe(`melondsds_libretro.${extension}`);
  expect(coreFile('3ds')).toBe(`azahar_libretro.${extension}`);
  expect(coreFile('gba')).toBe(`mgba_libretro.${extension}`);
  expect(() => coreFile('psx')).toThrow(/psx/);
  expect(() => coreFile('toString')).toThrow(/toString/);
});

test('las opciones de cada núcleo: a la resolución de la consola, el de DS no pide OpenGL', () => {
  expect(MELONDS.options(1)).toEqual({ melonds_start_time_mode: 'sync' });
  // macOS se quedó en OpenGL 4.1, y el modo `compute` pide 4.3 (ADR 0081).
  expect(MELONDS.options(3)).toEqual({ melonds_start_time_mode: 'sync', melonds_render_mode: MAC ? 'opengl' : 'compute', melonds_opengl_resolution: '3' });
  expect(AZAHAR.options(1)).toEqual({ citra_graphics_api: 'Vulkan', citra_resolution_factor: '1' });
  expect(AZAHAR.options(3)).toEqual({ citra_graphics_api: 'Vulkan', citra_resolution_factor: '3' });
  expect(MGBA.options(1)).toEqual({});
  expect([MELONDS.upscaling, AZAHAR.upscaling, MGBA.upscaling]).toEqual(['our-gl', 'own', 'none']);
});

test.skipIf(!existsSync(join(CORES, AZAHAR.file)))('el emulador de 3DS, sin juego: no hay memoria ni partida, y a más resolución no abre OpenGL', () => {
  const dir = mkdtempSync(join(tmpdir(), 'sslink-3ds-'));
  const region = { name: 'main', base: 0x0010_0000, size: 0x3ff0_0000 };
  const openGl = () => {
    throw new Error('no se tenía que abrir');
  };
  const emu = openEmulator({ id: '3ds', memoryMap: [region] }, CORES, { system: dir, save: dir }, { resolution: 2, openGl });
  try {
    expect(emu.coreVersion()).toMatch(/^Azahar .*-sslink\.\d+$/);
    expect(emu.resolution).toBe(2);
    expect(emu.canUpscale).toBe(true);
    expect(emu.regions()).toEqual([region]);
    expect(emu.read('main', { address: 0x0010_0000, length: 4 })).toBeNull();
    expect(emu.zones()).toEqual([]);
    expect(emu.writeSaveRam(new Uint8Array(4))).toBe(false);
    emu.setClockHour(3);
    expect(emu.clockHour()).toBe(3);
  } finally {
    emu.unload();
    rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
  }
});
