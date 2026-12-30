// A más resolución (ADR 0070): el núcleo real dibuja con OpenGL, sin ventana. En su propio archivo: un proceso, una ROM.
// Sin el OpenGL que hace falta (la integración continua, por ejemplo) se saltan.
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'vitest';
import { MELONDS } from './core-profiles';
import { LibretroEmulator } from './emulator';
import { CAPTURE_COLOR_AT, polygonsRom } from './test-rom';

const DLL = join(__dirname, '..', '..', '..', '..', 'cores', MELONDS.file);
const MAIN = { name: 'main', base: 0x02000000, size: 0x400000 };
const RED = 0x001f;

describe.skipIf(!existsSync(DLL))('con el doble de resolución', () => {
  const dir = mkdtempSync(join(tmpdir(), 'sslink-hd-'));
  let emu: LibretroEmulator;
  let frame: { rgba: Uint8ClampedArray; width: number; height: number } | null = null;
  let images = 0;
  let sounds = 0;
  /** Lo que ya había sonado o salido al cargar y escribir en la memoria. */
  let whileLoading = -1;

  beforeAll(() => {
    emu = new LibretroEmulator(DLL, { system: dir, save: dir }, [MAIN], { resolution: 2 });
    emu.onVideo((f) => {
      images++;
      frame = { ...f, rgba: f.rgba.slice() };
    });
    emu.onAudio(() => sounds++);
    // Pocos: con más de unas 16 capas a pantalla completa, `compute` se queda sin sitio y deja trozos sin pintar (ADR 0070).
    emu.load(polygonsRom(4), 'poligonos.nds');
    emu.write('main', CAPTURE_COLOR_AT, Uint8Array.of(RED & 0xff, RED >> 8));
    whileLoading = images + sounds;
    for (let i = 0; i < 20; i++) emu.runFrame();
  }, 60_000); // compila sus shaders
  afterAll(() => {
    emu.unload();
    rmSync(dir, { recursive: true, force: true });
  });
  beforeEach((t) => t.skip(emu.resolution !== 2, 'este equipo no tiene el OpenGL que hace falta'));

  const pixel = (x: number, y: number) => Array.from(frame!.rgba.subarray((y * frame!.width + x) * 4, (y * frame!.width + x) * 4 + 4));

  test('la imagen mide el doble, opaca, con la pantalla de arriba arriba y los colores en su sitio', () => {
    expect([frame!.width, frame!.height]).toEqual([512, 768]);
    const [r, g, b, a] = pixel(256, 192);
    expect(r).toBeGreaterThan(200);
    expect([g, b, a]).toEqual([0, 0, 255]);
    expect(pixel(256, 576)).not.toEqual([r, g, b, a]); // la de abajo no lleva el 3D
    expect(frame!.rgba.every((v, i) => i % 4 !== 3 || v === 255)).toBe(true);
  });

  // Con OpenGL, el núcleo no arranca la consola hasta su primer fotograma, y borra lo escrito antes.
  test('lo escrito en la memoria nada más cargar se queda, y para eso ni suena ni enseña nada', () => {
    expect(emu.read('main', { address: CAPTURE_COLOR_AT, length: 2 })!.raw).toEqual(Uint8Array.of(RED, 0));
    expect(whileLoading).toBe(0);
  });

  test('un fotograma que no se va a ver no da imagen, y el siguiente que se ve sale entero', () => {
    const before = images;
    for (let i = 0; i < 4; i++) emu.runFrame(false);
    expect(images).toBe(before);
    emu.runFrame(true);
    expect(images).toBe(before + 1);
    for (let y = 0; y < 384; y++) expect(pixel(256, y)[0], `línea ${y}`).toBeGreaterThan(200);
  });

  test('guarda un estado y vuelve a él', () => {
    const state = emu.saveState()!;
    for (let i = 0; i < 5; i++) emu.runFrame();
    expect(emu.loadState(state)).toBe(true);
    for (let i = 0; i < 5; i++) emu.runFrame();
    expect(pixel(256, 192)[0]).toBeGreaterThan(200);
  });
});
