// A más resolución (ADR 0070) y sin el modo `compute` (macOS, ADR 0081), entre dos polígonos que se tocan no se ve lo que hay detrás.
// En su propio archivo: un proceso, una ROM.
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { MELONDS } from './core-profiles';
import { LibretroEmulator } from './emulator';
import { seamRom } from './test-rom';

const DLL = join(__dirname, '..', '..', '..', '..', 'cores', MELONDS.file);
const CLASSIC = MELONDS.options(2).melonds_render_mode === 'opengl';

test.skipIf(!CLASSIC || !existsSync(DLL))(
  'entre dos polígonos que comparten un lado no se ve lo que hay detrás',
  () => {
    const dir = mkdtempSync(join(tmpdir(), 'sslink-seams-'));
    const emu = new LibretroEmulator(DLL, { system: dir, save: dir }, [{ name: 'main', base: 0x02000000, size: 0x400000 }], { resolution: 2 });
    try {
      let frame: { rgba: Uint8ClampedArray; width: number } | null = null;
      emu.onVideo((f) => (frame = { rgba: f.rgba.slice(), width: f.width }));
      emu.load(seamRom(), 'rendija.nds');
      expect(emu.resolution).toBe(2); // aquí no se salta: es lo que avisa de que en un Mac ya no se abre OpenGL
      for (let i = 0; i < 20; i++) emu.runFrame();
      const { rgba, width } = frame!;
      const seen = { rojo: 0, 'el fondo': 0, 'el azul de detrás': 0 };
      for (let at = 0; at < width * 384 * 4; at += 4) seen[rgba[at] > 200 ? 'rojo' : rgba[at + 2] > 200 ? 'el azul de detrás' : 'el fondo']++;
      expect(seen).toEqual({ rojo: width * 384, 'el fondo': 0, 'el azul de detrás': 0 });
    } finally {
      emu.unload();
      rmSync(dir, { recursive: true, force: true });
    }
  },
  60_000,
); // compila sus shaders
