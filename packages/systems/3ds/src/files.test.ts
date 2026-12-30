import { type RomReader, romBytes } from '@ss-link/core';
import { describe, expect, test } from 'vitest';
import { lz11, openGarc, paletteBitmap, romFiles } from './files';
import { cartridge, garcFile, lz11File, paletteImage } from './testing';

const bytes = (...n: number[]) => Uint8Array.from(n);
const rom = (files: Record<string, Uint8Array>) => romBytes(cartridge({ files }));
const all = async (file: RomReader | null) => file && [...(await file.read(0, 1000))];

describe('los archivos de la ROM', () => {
  const FILES = { 'a/0/0/1': bytes(1, 2, 3), 'a/0/0/2': bytes(4, 5), 'a/1/0/1': bytes(6), 'raíz.bin': bytes(7, 8) };

  test('cada uno por su ruta, sin salirse de él', async () => {
    const files = (await romFiles(rom(FILES)))!;
    for (const [path, content] of Object.entries(FILES)) expect(await all(files.open(path)), path).toEqual([...content]);
    expect([...(await files.open('a/0/0/1')!.read(1, 100))]).toEqual([2, 3]);
    expect(await files.open('a/0/0/1')!.read(3, 1)).toHaveLength(0);
  });

  test('lo que no está, y una carpeta, son null', async () => {
    const files = (await romFiles(rom(FILES)))!;
    for (const path of ['a/0/0/3', 'b/0', 'a/0/0', 'a', '']) expect(files.open(path), path).toBeNull();
  });

  test('un cartucho sin archivos, o algo que no es un cartucho, es null', async () => {
    expect(await romFiles(romBytes(cartridge()))).toBeNull();
    expect(await romFiles(romBytes(new Uint8Array(0x1000)))).toBeNull();
  });

  test('con las tablas rotas no se cuelga', async () => {
    const broken = cartridge({ files: FILES });
    const table = 0x6000 + 0x1000 + 0x28;
    new DataView(broken.buffer).setUint32(table + 4, 0, true); // la raíz es su propia hermana
    new DataView(broken.buffer).setUint32(table + 24 + 4, 24, true); // y «a», la suya
    expect((await romFiles(romBytes(broken)))!.open('b/0')).toBeNull();
  });
});

describe('los paquetes GARC', () => {
  test('sus archivos por número, leyendo solo el que se pide', async () => {
    const pack = garcFile([bytes(1, 2, 3), bytes(), bytes(9)]);
    const reads: number[] = [];
    const garc = (await openGarc({ read: async (o, n) => (reads.push(n), pack.slice(o, o + n)) }))!;
    expect(garc.count).toBe(3);
    reads.length = 0;
    expect(await garc.file(0)).toEqual(bytes(1, 2, 3));
    expect(reads).toEqual([3]);
    expect(await garc.file(1)).toEqual(bytes());
    expect(await garc.file(2)).toEqual(bytes(9));
    for (const n of [3, -1, 0.5]) expect(await garc.file(n), String(n)).toBeNull();
  });

  test('lo que no lo es, o está cortado, es null', async () => {
    const pack = garcFile([bytes(1, 2, 3)]);
    expect(await openGarc(romBytes(bytes(1, 2, 3)))).toBeNull();
    expect(await openGarc(romBytes(pack.slice(0, 0x30)))).toBeNull();
    expect(await (await openGarc(romBytes(pack.slice(0, -2))))!.file(0)).toBeNull();
  });
});

describe('la compresión LZ11', () => {
  test('lo que no se repite', () => {
    const data = Uint8Array.from({ length: 20 }, (_, i) => i * 3);
    expect(lz11(lz11File(data))).toEqual(data);
  });

  test('las repeticiones de sus tres tamaños', () => {
    const run = (length: number, ...copy: number[]) => lz11(bytes(0x11, (length + 1) & 0xff, (length + 1) >> 8, 0, 0x40, 7, ...copy));
    expect(run(5, 0x40, 0)).toEqual(new Uint8Array(6).fill(7));
    expect(run(0x11 + 0x23, 0x02, 0x30, 0)).toEqual(new Uint8Array(0x35).fill(7));
    expect(run(0x111 + 0x234, 0x10, 0x23, 0x40, 0)).toEqual(new Uint8Array(0x346).fill(7));
  });

  test('otra cosa, cortada, o que copia de antes del principio, es null', () => {
    expect(lz11(bytes(0x10, 4, 0, 0, 0, 1, 2, 3, 4))).toBeNull();
    expect(lz11(lz11File(new Uint8Array(20)).slice(0, -3))).toBeNull();
    expect(lz11(bytes(0x11, 6, 0, 0, 0x40, 7, 0x40, 5))).toBeNull();
    expect(lz11(bytes())).toBeNull();
  });
});

describe('las imágenes con paleta', () => {
  const [CLEAR, RED, GREEN, BLUE] = [0, 0xf801, 0x07c1, 0x003f];
  const at = (image: { width: number; rgba: Uint8Array }, x: number, y: number) => [
    ...image.rgba.subarray((y * image.width + x) * 4, (y * image.width + x) * 4 + 4),
  ];

  test.each([[4], [20]])('de 40×30 con %i colores: cada punto en su sitio, a su tamaño', (count) => {
    const colors = [CLEAR, RED, GREEN, BLUE, ...new Array(count - 4).fill(CLEAR)];
    const image = paletteBitmap(paletteImage(40, 30, colors, (x, y) => (x === 39 ? 1 : y === 29 ? 2 : x === 5 && y === 2 ? 3 : 0)))!;
    expect(image).toMatchObject({ width: 40, height: 30 });
    expect(image.rgba).toHaveLength(40 * 30 * 4);
    expect(at(image, 39, 12)).toEqual([255, 0, 0, 255]);
    expect(at(image, 3, 29)).toEqual([0, 255, 0, 255]);
    expect(at(image, 5, 2)).toEqual([0, 0, 255, 255]);
    expect(at(image, 2, 5)).toEqual([0, 0, 0, 0]);
  });

  test('de cada byte con dos puntos, el primero va en los 4 bits altos', () => {
    const image = paletteImage(8, 8, [CLEAR, RED], () => 0);
    image[2 + 2 + 2 * 2] = 0x10; // detrás de la paleta: su tipo, cuántos colores y los dos colores
    expect([at(paletteBitmap(image)!, 0, 0)[3], at(paletteBitmap(image)!, 1, 0)[3]]).toEqual([255, 0]);
  });

  test('un punto con un color que no está en la paleta es transparente', () => {
    expect(at(paletteBitmap(paletteImage(8, 8, [RED], () => 3))!, 0, 0)).toEqual([0, 0, 0, 0]);
  });

  test('lo que no lo es, o está cortado, es null', () => {
    const good = paletteImage(40, 30, [CLEAR, RED], () => 1);
    expect(paletteBitmap(bytes(1, 2, 3))).toBeNull();
    expect(paletteBitmap(good.slice(0, -1))).toBeNull();
    expect(paletteBitmap(good.slice(600))).toBeNull();
    const other = good.slice();
    other[0] = 1; // sin paleta: otro formato
    expect(paletteBitmap(other)).toBeNull();
  });
});
