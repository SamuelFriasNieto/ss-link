import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import koffi from 'koffi';
import { afterAll, beforeAll, expect, test, vi } from 'vitest';
import { CoreOptions } from './core-options';
import { LibretroCore } from './libretro';
import { PIXEL_FORMAT } from './libretro-types';

/**
 * El núcleo de 3DS (ADR 0073): lo que ss-link le ha añadido. Un proceso, una carga, así que cada ejecución prueba una cosa:
 * con Vulkan, el programa libre de `SSLINK_3DS_PROGRAM` (lo baja `core-azahar.yml`); con `SSLINK_NO_VULKAN`, en un equipo
 * sin él, que lo diga en vez de cerrarse. Sin el núcleo o sin el programa, se saltan.
 */
const DLL = join(__dirname, '..', '..', '..', '..', 'cores', 'azahar_libretro.dll');
const PROGRAM = process.env.SSLINK_3DS_PROGRAM ?? '';
const NO_VULKAN = !!process.env.SSLINK_NO_VULKAN;
if (PROGRAM && !existsSync(PROGRAM)) throw new Error(`No existe ${PROGRAM}: se saltaría todo y parecería que va bien.`);
const ready = existsSync(DLL) && existsSync(PROGRAM);

let dir: string;
let core: LibretroCore | null = null;
let image: { rgba: Uint8ClampedArray; width: number; height: number } | null = null;

beforeAll(() => {
  if (!existsSync(DLL)) return;
  dir = mkdtempSync(join(tmpdir(), 'sslink-3ds-'));
  core = new LibretroCore(
    DLL,
    { system: dir, save: dir },
    { video: (rgba, width, height) => (image = { rgba, width, height }), audio: () => {}, input: () => 0 },
    new CoreOptions({ citra_graphics_api: 'Vulkan' }),
  );
});

afterAll(() => {
  core?.unload();
  if (dir) rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
});

test.skipIf(!existsSync(DLL))('es el núcleo propio y ofrece la memoria del juego', () => {
  expect(core!.systemInfo()).toMatchObject({ name: 'Azahar', version: expect.stringMatching(/-sslink\.\d+$/), needFullpath: true });
  const { read, write, regions } = memory();
  expect(read(0x0010_0000, 4)).toBeNull(); // sin juego no hay nada que leer, pero no se cae
  expect(write(0x0010_0000, Uint8Array.of(1))).toBe(false);
  expect(regions()).toEqual([]);
});

// Aquí solo qué ritmos admite: el programa libre no suena. Que el sonido vaya a ese ritmo se mide con un juego (`tools/sound`).
test.skipIf(!ready)('el sonido puede ir de 10 veces más deprisa a 10 más despacio que el juego', () => {
  expect([0.1, 0.5, 3, 5, 10, 1].map(setSlowdown)).toEqual([true, true, true, true, true, true]);
  expect([0, -1, 0.09, 10.1, NaN, Infinity].map(setSlowdown)).toEqual([false, false, false, false, false, false]);
});

test.skipIf(!ready || !NO_VULKAN)('sin Vulkan rechaza la carga, sin cerrar el proceso', () => {
  expect(() => core!.loadGame(PROGRAM)).toThrow(/Vulkan 1\.1.*controlador/);
});

/** Un cartucho sin juego: lo justo para que el núcleo lea sus cabeceras. Dice que está cifrado; `readable`, si es mentira. */
function markedCartridge(name: string, readable: boolean): string {
  const [NCCH, TITLE] = [0x4000, 0x0004_0000_0005_5e00n];
  const rom = Buffer.alloc(0x6000);
  rom.write('NCSD', 0x100);
  rom.writeUInt32LE(NCCH / 0x200, 0x120); // dónde empieza el juego y cuánto ocupa, en bloques
  rom.writeUInt32LE((rom.length - NCCH) / 0x200, 0x124);
  rom.write('NCCH', NCCH + 0x100);
  rom.writeUInt32LE((rom.length - NCCH) / 0x200, NCCH + 0x104);
  rom.writeBigUInt64LE(TITLE, NCCH + 0x118);
  rom.writeUInt32LE(0x400, NCCH + 0x180); // tiene cabecera extendida
  rom.writeUInt32LE(8, NCCH + 0x1b0); // y archivos
  rom.writeUInt32LE(1, NCCH + 0x1b4);
  rom.writeBigUInt64LE(readable ? TITLE : 0xa5a5_a5a5_a5a5_a5a5n, NCCH + 0x400);
  const path = join(dir, name);
  writeFileSync(path, rom);
  return path;
}

// Sin Vulkan, el núcleo mira la ROM antes que la tarjeta: si se queja de Vulkan es que la ROM le vale.
test.skipIf(!existsSync(DLL) || !NO_VULKAN)('una copia descifrada que se dice cifrada le vale; una cifrada, no', () => {
  expect(() => core!.loadGame(markedCartridge('cifrada.3ds', false))).toThrow(/cargar la ROM|cifrada/);
  expect(() => core!.loadGame(markedCartridge('marcada.3ds', true))).toThrow(/Vulkan 1\.1/);
});

test.skipIf(!ready || NO_VULKAN)(
  'abre Vulkan sin ayuda, entrega la imagen, deja leer y escribir la memoria y poner la hora',
  () => {
    expect(setClock(HALF_PAST_TEN)).toBe(false); // sin juego no hay reloj, pero no se cae
    expect(core!.loadGame(PROGRAM)).toMatchObject({ width: 400, height: 480 });
    const video = vi.spyOn(core as unknown as { video(data: unknown): void }, 'video');
    for (let i = 0; i < 300; i++) core!.runFrame();

    // Al arrancar, el programa tarda en enseñar algo: hasta entonces la imagen es la misma, y no se vuelve a traer.
    const fresh = video.mock.calls.map(([data]) => !!data);
    expect(fresh).toHaveLength(300);
    expect(fresh[0]).toBe(true);
    expect(fresh.slice(1, 5)).toEqual([false, false, false, false]);
    expect(fresh.slice(200)).toContain(true);

    expect(image).toMatchObject({ width: 400, height: 480 });
    const pixels = new Uint32Array(image!.rgba.buffer, image!.rgba.byteOffset, 400 * 480);
    expect(new Set(pixels).size).toBeGreaterThan(8); // ni negra ni de un solo color
    expect(pixels.every((c) => c >>> 24 === 0xff)).toBe(true); // la ventana la pinta como llega: sin nada transparente
    // Cada imagen llega en el mismo búfer, ya con los colores en el orden de la ventana: no hay que recorrerla.
    expect((core as unknown as { pixelFormat: number }).pixelFormat).toBe(PIXEL_FORMAT.RGBA8888);

    const { read, write, regions } = memory();
    const code = regions().find(([base]) => base === 0x0010_0000)!;
    expect(code[1]).toBeGreaterThanOrEqual(0x1000);
    const end = code[0] + code[1];
    const last = read(end - 16, 16)!;
    expect(last).toHaveLength(16);
    expect(read(0, 16)).toBeNull();
    const changed = last.map((b) => b ^ 0xff);
    expect(write(end - 16, changed)).toBe(true);
    expect(read(end - 16, 16)).toEqual(changed);
    expect(write(end - 16, last)).toBe(true);

    // La hora: la consola la tiene al momento, y desde ahí corre con el juego, también tras cargar un estado.
    expect(setClock(HALF_PAST_TEN)).toBe(true);
    expect(consoleClock(read)).toBe(HALF_PAST_TEN);
    const state = core!.serialize()!;
    expect(setClock(HALF_PAST_TEN + 3_600_000)).toBe(true);
    expect(consoleClock(read)).toBe(HALF_PAST_TEN + 3_600_000);
    expect(core!.unserialize(state)).toBe(true);
    expect(setClock(HALF_PAST_TEN + 7_200_000)).toBe(true);
    expect(consoleClock(read)).toBe(HALF_PAST_TEN + 7_200_000);

    // Una imagen que no se va a ver no se trae de la tarjeta gráfica: llega un fotograma repetido, sin datos.
    video.mockClear();
    for (let i = 0; i < 5; i++) core!.runFrame(false);
    expect(video.mock.calls.map(([data]) => !!data)).toEqual([false, false, false, false, false]);
    image = null;
    core!.runFrame(); // lo que cambió mientras no se veía no se pierde
    expect(image).toMatchObject({ width: 400, height: 480 });
    expect(new Set(new Uint32Array(image!.rgba.buffer, image!.rgba.byteOffset, 400 * 480)).size).toBeGreaterThan(8);

    // Aunque nada diga que ha cambiado, una de cada diez viene: si algo pintara sin avisar, no se quedaría parada. Para que
    // la imagen se quede quieta, se para el programa: todo su código pasa a ser un salto a sí mismo.
    expect(write(code[0], new Uint8Array(new Uint32Array(code[1] / 4).fill(0xeaff_fffe).buffer))).toBe(true);
    for (let i = 0; i < 10; i++) core!.runFrame();
    video.mockClear();
    for (let i = 0; i < 40; i++) core!.runFrame();
    const came = video.mock.calls.flatMap(([data], i) => (data ? [i] : []));
    expect(came).toEqual([0, 10, 20, 30].map((i) => came[0] + i));
    expect(came[0]).toBeLessThan(10);
  },
  120_000,
);

/** En milisegundos desde el año 2000. */
const HALF_PAST_TEN = Date.UTC(2026, 11, 26, 22, 30) - Date.UTC(2000, 0, 1);

const setClock = (milliseconds: number): boolean => koffi.load(DLL).func('bool sslink_set_clock(uint64_t milliseconds)')(milliseconds);

const setSlowdown = (slowdown: number): boolean => koffi.load(DLL).func('bool sslink_set_sound_slowdown(double slowdown)')(slowdown);

/** La hora que leen los programas, en la página que la consola comparte con todos: dos fichas, y un contador que dice cuál vale. */
function consoleClock(read: (address: number, size: number) => Uint8Array | null): number {
  const page = new DataView(read(0x1ff8_1000, 0x60)!.buffer);
  const since1900 = page.getBigUint64(page.getUint32(0, true) % 2 ? 0x40 : 0x20, true);
  return Number(since1900) - (Date.UTC(2000, 0, 1) - Date.UTC(1900, 0, 1));
}

function memory() {
  const lib = koffi.load(DLL);
  const read = lib.func('bool sslink_read(uint32_t address, _Out_ uint8_t *out, uint32_t size)');
  const write = lib.func('bool sslink_write(uint32_t address, const uint8_t *data, uint32_t size)');
  const regions = lib.func('uint32_t sslink_regions(_Out_ uint32_t *out, uint32_t max)');
  return {
    read: (address: number, size: number) => {
      const out = new Uint8Array(size);
      return read(address, out, size) ? out : null;
    },
    write: (address: number, data: Uint8Array): boolean => write(address, data, data.length),
    regions: () => {
      const out = new Uint32Array(512);
      const count = Math.min(regions(out, 256) as number, 256);
      return Array.from({ length: count }, (_, i) => [out[i * 2], out[i * 2 + 1]] as const);
    },
  };
}
