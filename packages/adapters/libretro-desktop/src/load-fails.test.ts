// El motivo de una ROM que el núcleo no admite lo lee el jugador (ADR 0075). Archivo aparte: un proceso, una ROM.
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { MELONDS } from './core-profiles';
import { LibretroEmulator } from './emulator';

const DLL = join(__dirname, '..', '..', '..', '..', 'cores', MELONDS.file);

test.skipIf(!existsSync(DLL))('una ROM que el núcleo no admite lo dice en el idioma de la app', () => {
  const dir = mkdtempSync(join(tmpdir(), 'sslink-no-carga-'));
  const emu = new LibretroEmulator(DLL, { system: dir, save: dir }, [], { locale: 'en' });
  try {
    expect(() => emu.load(new Uint8Array(0x200), 'vacia.nds')).toThrow("The emulator couldn't load the ROM: vacia.nds");
  } finally {
    emu.unload();
    rmSync(dir, { recursive: true, force: true });
  }
});
