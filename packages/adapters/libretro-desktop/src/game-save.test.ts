import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { MELONDS } from './core-profiles';
import { LibretroEmulator } from './emulator';
import type { GameSave } from './game-save';
import { idleRom } from './test-rom';

const DLL = join(__dirname, '..', '..', '..', '..', 'cores', 'melondsds_libretro.dll');

test.skipIf(!existsSync(DLL))('el emulador lleva la partida por donde diga el perfil: la prepara antes de cargar y le cuenta cada fotograma', () => {
  const dir = mkdtempSync(join(tmpdir(), 'sslink-partida-'));
  const calls: string[] = [];
  const save: GameSave = {
    start: (path) => void calls.push(`start ${path}`),
    read: () => Uint8Array.of(7),
    write: (data) => calls.push(`write ${data.length}`) > 0,
    advanced: () => void calls.push('advanced'),
  };
  const emu = new LibretroEmulator(DLL, { system: dir, save: dir }, [], {}, { ...MELONDS, save: (_core, saveDir) => (calls.push(`save ${saveDir}`), save) });
  try {
    const missing = join(dir, 'no-existe.nds');
    expect(() => emu.load(null, missing)).toThrow(); // el juego no llega a cargarse, pero la partida ya se había preparado
    expect(emu.saveRam()).toBeNull();
    emu.load(idleRom(), 'prueba.nds');
    expect(emu.writeSaveRam(new Uint8Array(3))).toBe(true);
    emu.runFrame();
    emu.runFrame(false);
    expect(emu.saveRam()).toEqual(Uint8Array.of(7));
    expect(calls).toEqual([`save ${dir}`, `start ${missing}`, 'start prueba.nds', 'write 3', 'advanced', 'advanced']);
  } finally {
    emu.unload();
    rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
  }
});
