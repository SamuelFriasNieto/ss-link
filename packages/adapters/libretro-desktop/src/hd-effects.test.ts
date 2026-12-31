// A más resolución (ADR 0070) y sin el modo `compute` (macOS, ADR 0081), la niebla y los contornos de la DS salen como a 1×.
// En su propio archivo: un proceso, una ROM.
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { MELONDS } from './core-profiles';
import { LibretroEmulator } from './emulator';
import { effectsRom } from './test-rom';

const DLL = join(__dirname, '..', '..', '..', '..', 'cores', MELONDS.file);
const CLASSIC = MELONDS.options(2).melonds_render_mode === 'opengl';

test.skipIf(!CLASSIC || !existsSync(DLL))(
  'la niebla tapa lo que la lleva, y cada objeto tiene su contorno',
  () => {
    const dir = mkdtempSync(join(tmpdir(), 'sslink-effects-'));
    const emu = new LibretroEmulator(DLL, { system: dir, save: dir }, [{ name: 'main', base: 0x02000000, size: 0x400000 }], { resolution: 2 });
    try {
      let frame: { rgba: Uint8ClampedArray; width: number } | null = null;
      emu.onVideo((f) => (frame = { rgba: f.rgba.slice(), width: f.width }));
      emu.load(effectsRom(), 'efectos.nds');
      expect(emu.resolution).toBe(2); // aquí no se salta: es lo que avisa de que en un Mac ya no se abre OpenGL
      for (let i = 0; i < 20; i++) emu.runFrame();
      const { rgba, width } = frame!;
      const colors: Record<string, string> = { '000': 'negro', '111': 'blanco', '100': 'rojo', '010': 'verde', '001': 'azul' };
      /** Los colores que se cruzan en una línea que pasa por los dos cuadrados. */
      const crossed = Array.from({ length: width }, (_, x) => {
        const at = (192 * width + x) * 4;
        const bits = [...rgba.subarray(at, at + 3)].map((v) => (v > 127 ? 1 : 0)).join('');
        return colors[bits] ?? bits;
      }).filter((color, x, line) => color !== line[x - 1]);
      expect(crossed).toEqual(['negro', 'verde', 'blanco', 'verde', 'negro', 'rojo', 'negro']);
    } finally {
      emu.unload();
      rmSync(dir, { recursive: true, force: true });
    }
  },
  60_000,
); // compila sus shaders
