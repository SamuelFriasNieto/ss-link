// Con el 3D en pantalla, un fotograma que se va a ver sale entero aunque los anteriores no se dibujaran (ADR 0032).
// melonDS dibuja el 3D en otro hilo y el 2D espera cada línea al componerla: si los fotogramas sin dibujar no esperan,
// en el siguiente el 2D coge líneas que el 3D aún no ha pintado y salen franjas negras. En su propio archivo: un
// proceso, una ROM.
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, expect, test } from 'vitest';
import { MELONDS } from './core-profiles';
import { LibretroEmulator } from './emulator';
import { CAPTURE_COLOR_AT, polygonsRom } from './test-rom';

const DLL = join(__dirname, '..', '..', '..', '..', 'cores', MELONDS.file);
const MAIN = { name: 'main', base: 0x02000000, size: 0x400000 };
const GREEN = 0x03e0;
const BLACK = 0xff000000; // como lo deja el adaptador: RGBA, opaco

const dir = mkdtempSync(join(tmpdir(), 'sslink-skip3d-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

test.skipIf(!existsSync(DLL))(
  'con el 3D, tras fotogramas sin dibujar, el que se ve no tiene franjas sin pintar',
  () => {
    const emu = new LibretroEmulator(DLL, { system: dir, save: dir }, [MAIN]);
    let frame: { rgba: Uint8ClampedArray; width: number } | null = null;
    emu.onVideo((f) => (frame = { rgba: f.rgba.slice(), width: f.width }));
    /** El píxel del centro de cada línea de la pantalla de arriba (la A, la del 3D). */
    const lines = () => {
      const { rgba, width } = frame!;
      const view = new DataView(rgba.buffer, rgba.byteOffset);
      return Array.from({ length: 192 }, (_, y) => view.getUint32((y * width + 128) * 4, true));
    };
    try {
      emu.load(polygonsRom(), 'poligonos.nds');
      // Un color fijo: el 3D va uno o dos fotogramas por detrás, así que cambiarlo mezclaría colores en una imagen buena.
      emu.write('main', CAPTURE_COLOR_AT, Uint8Array.of(GREEN & 0xff, GREEN >> 8));
      for (let i = 0; i < 10; i++) emu.runFrame(true); // que arranque
      let round = 0;
      for (const every of [1, 2, 3, 4]) {
        for (let batch = 0; batch < 8; batch++, round++) {
          frame = null;
          for (let i = 0; i < every; i++) emu.runFrame(i === every - 1);
          expect(frame, `tanda ${round}: sin imagen`).not.toBeNull();
          const all = lines();
          expect(all[0], `tanda ${round} (1 de cada ${every}): la pantalla no está pintada`).not.toBe(BLACK);
          const unpainted = all.map((p, y) => (p === all[0] ? -1 : y)).filter((y) => y >= 0);
          expect(unpainted, `tanda ${round} (1 de cada ${every}): líneas sin pintar`).toEqual([]);
        }
      }
    } finally {
      emu.unload();
    }
  },
  60_000,
); // dibujar 200 polígonos en cada fotograma lleva un rato
