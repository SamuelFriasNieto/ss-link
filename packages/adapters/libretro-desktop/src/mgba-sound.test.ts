// El parche de sonido del núcleo de GBA (ADR 0080): los canales del chip van más despacio cuando el juego lo pide. Archivo
// aparte: cada uno corre en su proceso, y el núcleo solo carga una ROM (ADR 0005).
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { openEmulator } from './cores';
import { LibretroCore } from './libretro';

const CORES = join(__dirname, '..', '..', '..', '..', 'cores');
const DLL = join(CORES, 'mgba_libretro.dll');
const MAIN = { name: 'main', base: 0x0200_0000, size: 0x0800_0000 };
/** Lo que la ROM pide al núcleo en cada vuelta, y el volumen de una nota nueva, si la hay: aquí los escribe el test. */
const ASKED = 0x0200_0000;
const NOTE = ASKED + 4;

/** Toca un tono de 256 Hz en el primer canal, y sin parar copia en 0x0400008C lo que haya en `ASKED` y toca lo que haya en `NOTE`. */
function toneRom(): Uint8Array {
  const rom = new Uint8Array(0x400);
  const view = new DataView(rom.buffer);
  view.setUint32(0, 0xea00002e, true); // b 0x080000C0
  rom[0xb2] = 0x96;
  [
    0xe3a00301, // mov r0, #0x04000000
    0xe3a01080, 0xe1c018b4, // el sonido, encendido (0x84)
    0xe59f1044, 0xe1c018b0, // los cuatro canales a los dos lados, con todo el volumen (0x80)
    0xe3a01002, 0xe1c018b2, // y los del chip, enteros (0x82)
    0xe59f1038, 0xe1c016b2, // mitad arriba y mitad abajo, volumen fijo (0x62)
    0xe59f1034, 0xe1c016b4, // suena, a 131072 / (2048 - 1536) Hz (0x64)
    0xe3a02402, // mov r2, #0x02000000
    0xe5921000, // ldr r1, [r2]
    0xe1c018bc, // strh r1, [r0, #0x8C]
    0xe5921004, // ldr r1, [r2, #4]
    0xe3510000, // cmp r1, #0
    0x11c016b2, // strhne r1, [r0, #0x62]
    0x13a01c86, 0x11c016b4, // suena desde el principio
    0x13a01000, 0x15821004, // y no se repite
    0xeafffff5, // b al primer ldr
    0x0000ff77, 0x0000f080, 0x00008600,
  ].forEach((word, i) => view.setUint32(0xc0 + i * 4, word, true));
  return rom;
}

/** El fijado puede ser aún el de antes del parche: `core-mgba.yml` lo prueba con el recién compilado. Cualquier otro tiene que llevarlo. */
const UNPATCHED = '0.11-0756cfb-sslink.1';

function patched(): boolean {
  if (!existsSync(DLL)) return false;
  const quiet = { video: () => {}, audio: () => {}, input: () => 0 };
  const { version } = new LibretroCore(DLL, { system: tmpdir(), save: tmpdir() }, quiet).systemInfo();
  return !version.includes(UNPATCHED);
}

test.skipIf(!patched())('el sonido del chip va tantas veces más despacio como pide el juego', () => {
  const dir = mkdtempSync(join(tmpdir(), 'sslink-gba-'));
  const emu = openEmulator({ id: 'gba', memoryMap: [MAIN] }, CORES, { system: dir, save: dir });
  let left: number[] = [];
  emu.onAudio((s) => {
    for (let i = 0; i < s.length; i += 2) left.push(s[i]);
  });
  try {
    const { fps } = emu.load(toneRom(), join(dir, 'tono.gba'));
    emu.runFrame();
    /** Cuántos ciclos por segundo suenan con ese valor. */
    const hertz = (asked: number) => {
      emu.write('main', ASKED, Uint8Array.of(asked & 0xff, asked >> 8));
      for (let i = 0; i < 5; i++) emu.runFrame();
      left = [];
      for (let i = 0; i < 60; i++) emu.runFrame();
      const middle = (Math.min(...left) + Math.max(...left)) / 2;
      return left.filter((v, i) => i > 0 && v > middle && left[i - 1] <= middle).length / (60 / fps);
    };
    for (const [asked, slower] of [[0, 1], [4, 1], [8, 2], [6, 1.5], [20, 5], [2, 0.5], [65, 1], [0xffff, 1], [0, 1]]) {
      expect(Math.abs(hertz(asked) - 256 / slower), `con ${asked}`).toBeLessThan(2);
    }

    /** Cuántos fotogramas se oye una nota que baja sola de volumen hasta callarse: 15 pasos de 1/64 de segundo. */
    const fading = (asked: number) => {
      emu.write('main', ASKED, Uint8Array.of(asked, 0));
      emu.runFrame();
      emu.write('main', NOTE, Uint8Array.of(0x80, 0xf1));
      let frames = 0;
      for (let i = 1; i <= 100; i++) {
        left = [];
        emu.runFrame();
        if (Math.max(...left) - Math.min(...left) > 100) frames = i;
      }
      return frames;
    };
    for (const [asked, slower] of [[4, 1], [16, 4], [6, 1.5]]) {
      expect(Math.abs(fading(asked) - (15 / 64) * fps * slower), `el volumen, con ${asked}`).toBeLessThan(3);
    }
  } finally {
    emu.unload();
    rmSync(dir, { recursive: true, force: true });
  }
});
