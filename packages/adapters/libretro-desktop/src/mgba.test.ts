// El núcleo de GBA de verdad (`tools/core/mgba`), con un programa hecho aquí: no puede haber juegos. Corre con el fijado y, en `core-mgba.yml`, con el recién compilado.
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { MGBA } from './core-profiles';
import { LibretroCore } from './libretro';

const DLL = join(__dirname, '..', '..', '..', '..', 'cores', MGBA.file);

/** Una ROM de GBA que pinta de rojo el primer píxel y se queda quieta. */
function redPixelRom(): Uint8Array {
  const rom = new Uint8Array(0x400);
  const view = new DataView(rom.buffer);
  view.setUint32(0, 0xea00002e, true); // b 0x080000C0, tras la cabecera
  rom[0xb2] = 0x96; // el valor fijo de toda cabecera de GBA
  const code = [
    0xe3a00301, // mov r0, #0x04000000   el registro de la pantalla
    0xe3a01b01, // mov r1, #0x400        el fondo 2...
    0xe3811003, // orr r1, r1, #3        ...en modo 3: un color por píxel
    0xe1c010b0, // strh r1, [r0]
    0xe3a00406, // mov r0, #0x06000000   la memoria de vídeo
    0xe3a0101f, // mov r1, #0x1F         rojo
    0xe1c010b0, // strh r1, [r0]
    0xeafffffe, // b .
  ];
  code.forEach((word, i) => view.setUint32(0xc0 + i * 4, word, true));
  return rom;
}

test.skipIf(!existsSync(DLL))('el núcleo de GBA es el nuestro, ejecuta un programa y da su imagen', () => {
  const dir = mkdtempSync(join(tmpdir(), 'sslink-gba-'));
  let frame: { rgba: number[]; width: number; height: number } | null = null;
  const core = new LibretroCore(
    DLL,
    { system: dir, save: dir },
    {
      video: (rgba, width, height) => (frame = { rgba: [...rgba.subarray(0, 8)], width, height }),
      audio: () => {},
      input: () => 0,
    },
  );
  try {
    const info = core.systemInfo();
    expect(info.name).toBe('mGBA');
    expect(core.loadGame(join(dir, 'rojo.gba'), redPixelRom())).toMatchObject({ width: 240, height: 160 });
    for (let i = 0; i < 5; i++) core.runFrame();
    expect(frame).toEqual({ rgba: [248, 0, 0, 255, 0, 0, 0, 255], width: 240, height: 160 });
    expect(info.version).toMatch(/-sslink\.\d+$/);
  } finally {
    core.unload();
    rmSync(dir, { recursive: true, force: true });
  }
});
