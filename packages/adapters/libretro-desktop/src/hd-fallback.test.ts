// Un equipo sin OpenGL suficiente juega como siempre, por software (ADR 0070). En su propio archivo: un proceso, una ROM.
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test, vi } from 'vitest';
import { MELONDS } from './core-profiles';
import { LibretroEmulator } from './emulator';
import { idleRom } from './test-rom';

const DLL = join(__dirname, '..', '..', '..', '..', 'cores', MELONDS.file);

test.skipIf(!existsSync(DLL))('si no se puede abrir OpenGL, el juego se dibuja a la resolución de la consola y se dice', () => {
  const dir = mkdtempSync(join(tmpdir(), 'sslink-hd-'));
  const warned = vi.spyOn(console, 'warn').mockImplementation(() => {});
  const openGl = () => {
    throw new Error('Sin OpenGL 4.3');
  };
  const emu = new LibretroEmulator(DLL, { system: dir, save: dir }, [{ name: 'main', base: 0x02000000, size: 0x400000 }], { resolution: 2, openGl });
  try {
    let size: number[] = [];
    emu.onVideo((f) => (size = [f.width, f.height]));
    emu.load(idleRom(), 'quieta.nds');
    emu.runFrame();
    expect(size).toEqual([256, 384]);
    expect(emu.resolution).toBe(1);
    expect(warned).toHaveBeenCalledOnce();
  } finally {
    emu.unload();
    warned.mockRestore();
    rmSync(dir, { recursive: true, force: true });
  }
});
