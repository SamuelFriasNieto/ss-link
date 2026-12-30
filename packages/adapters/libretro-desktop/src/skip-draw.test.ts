// Un fotograma que se va a ver sale entero aunque los anteriores no se dibujaran (ADR 0032): ni franjas negras ni líneas
// de otro fotograma. En su propio archivo: un proceso, una ROM.
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, expect, test } from 'vitest';
import { MELONDS } from './core-profiles';
import { LibretroEmulator } from './emulator';
import { backdropRom, CAPTURE_COLOR_AT } from './test-rom';

const DLL = join(__dirname, '..', '..', '..', '..', 'cores', MELONDS.file);
const MAIN = { name: 'main', base: 0x02000000, size: 0x400000 };
const COLORS = [0x001f, 0x03e0, 0x7c00, 0x7fff, 0x0210]; // rojo, verde, azul, blanco, otro

const dir = mkdtempSync(join(tmpdir(), 'sslink-skip-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

test.skipIf(!existsSync(DLL))('tras fotogramas sin dibujar, el que se ve tiene todas sus líneas del color de ahora', () => {
  const emu = new LibretroEmulator(DLL, { system: dir, save: dir }, [MAIN]);
  let frame: { rgba: Uint8ClampedArray; width: number } | null = null;
  emu.onVideo((f) => (frame = { rgba: f.rgba.slice(), width: f.width }));
  /** El primer píxel de cada línea de la pantalla de arriba (la A). */
  const lines = () => {
    const { rgba, width } = frame!;
    const view = new DataView(rgba.buffer, rgba.byteOffset);
    return Array.from({ length: 192 }, (_, y) => view.getUint32(y * width * 4, true));
  };
  try {
    emu.load(backdropRom({ capture: false }), 'fondo.nds');
    let round = 0;
    let before = -1;
    for (const every of [2, 3, 4, 5]) {
      for (let batch = 0; batch < 20; batch++, round++) {
        const color = COLORS[round % COLORS.length];
        emu.write('main', CAPTURE_COLOR_AT, Uint8Array.of(color & 0xff, color >> 8));
        frame = null;
        for (let i = 0; i < every; i++) emu.runFrame(i === every - 1);
        expect(frame, `tanda ${round}: sin imagen`).not.toBeNull();
        const all = lines();
        // El color cambia en cada tanda: si la línea 0 es la de antes, la imagen es vieja.
        if (round > 2) expect(all[0], `tanda ${round} (1 de cada ${every}): imagen vieja`).not.toBe(before);
        const odd = all.map((p, y) => (p === all[0] ? -1 : y)).filter((y) => y >= 0);
        expect(odd, `tanda ${round} (1 de cada ${every}): líneas de otro color`).toEqual([]);
        before = all[0];
      }
    }
  } finally {
    emu.unload();
  }
});
