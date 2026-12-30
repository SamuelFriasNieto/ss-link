// Sin los bytes de la ROM, el emulador abre el archivo por su cuenta (ADR 0072). Archivo aparte: un proceso, una ROM.
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { MELONDS } from './core-profiles';
import { LibretroEmulator } from './emulator';
import { idleRom } from './test-rom';

const DLL = join(__dirname, '..', '..', '..', '..', 'cores', MELONDS.file);

test.skipIf(!existsSync(DLL))('con null en lugar de la ROM, carga la del archivo', () => {
  const dir = mkdtempSync(join(tmpdir(), 'sslink-archivo-'));
  const rom = join(dir, 'quieta.nds');
  writeFileSync(rom, idleRom());
  const emu = new LibretroEmulator(DLL, { system: dir, save: dir }, [{ name: 'main', base: 0x02000000, size: 0x400000 }]);
  try {
    expect(emu.load(null, rom)).toMatchObject({ width: 256, height: 384 });
    emu.runFrame();
    expect(emu.read('main', { address: 0x02000000, length: 4 })!.u32(0x02000000)).toBe(0xeafffffe); // su código: b .
  } finally {
    emu.unload();
    rmSync(dir, { recursive: true, force: true });
  }
});
