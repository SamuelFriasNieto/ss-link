// La captura de pantalla de la DS escribe en la VRAM de la consola: un fotograma que no se va a ver tiene que capturar
// igual, o el juego cambiaría (ADR 0032). En su propio archivo: un proceso, una ROM.
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, expect, test } from 'vitest';
import { MELONDS } from './core-profiles';
import { LibretroEmulator } from './emulator';
import { CAPTURE_COLOR_AT, CAPTURED_AT, captureRom } from './test-rom';

const DLL = join(__dirname, '..', '..', '..', '..', 'cores', MELONDS.file);
const MAIN = { name: 'main', base: 0x02000000, size: 0x400000 };
const RED = 0x001f;
const GREEN = 0x03e0;
const OPAQUE = 0x8000; // la captura marca cada píxel con el bit 15

const dir = mkdtempSync(join(tmpdir(), 'sslink-capture-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

test.skipIf(!existsSync(DLL))('la captura de pantalla de la DS sigue en los fotogramas que no se van a ver', () => {
  const emu = new LibretroEmulator(DLL, { system: dir, save: dir }, [MAIN]);
  const captured = () => emu.read('main', { address: CAPTURED_AT, length: 4 })!.u32(CAPTURED_AT)! & 0xffff;
  const color = (c: number) => emu.write('main', CAPTURE_COLOR_AT, Uint8Array.of(c & 0xff, c >> 8));
  try {
    emu.load(captureRom(), 'captura.nds');
    color(RED);
    for (let i = 0; i < 5; i++) emu.runFrame(true);
    expect(captured()).toBe(OPAQUE | RED); // la ROM captura de verdad

    color(GREEN);
    for (let i = 0; i < 5; i++) emu.runFrame(false);
    expect(captured()).toBe(OPAQUE | GREEN);
  } finally {
    emu.unload();
  }
});
