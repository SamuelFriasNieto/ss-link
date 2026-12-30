import type { RomReader } from '@ss-link/core';
import { describe, expect, test } from 'vitest';
import { drawTiles, ncgr, nclr, openNarc, romFiles } from './files';
import { narcFile, ncgrFile, nclrFile, ndsRom } from './testing';

/** Una ROM en memoria como puerto `ROM`, que cuenta cuántos bytes se leen. */
function reader(rom: Uint8Array) {
  const stats = { bytes: 0 };
  const read: RomReader = { read: async (offset, length) => ((stats.bytes += length), rom.slice(offset, offset + length)) };
  return { read, stats };
}

const all = async (r: RomReader | null) => (r ? [...(await r.read(0, 1 << 20))] : null);

describe('romFiles', () => {
  test('abre cada archivo por su ruta, también en carpetas anidadas', async () => {
    const rom = ndsRom({
      'a/0/0/4': new Uint8Array([1, 2, 3]),
      'a/0/0/5': new Uint8Array([4]),
      'pbr/otro.narc': new Uint8Array([5, 6]),
      'raiz.bin': new Uint8Array([7]),
    });
    const files = await romFiles(reader(rom).read);
    expect(await all(files.open('a/0/0/4'))).toEqual([1, 2, 3]);
    expect(await all(files.open('a/0/0/5'))).toEqual([4]);
    expect(await all(files.open('pbr/otro.narc'))).toEqual([5, 6]);
    expect(await all(files.open('raiz.bin'))).toEqual([7]);
  });

  test('un trozo de un archivo no se sale de él', async () => {
    const files = await romFiles(reader(ndsRom({ 'a/x': new Uint8Array([1, 2, 3, 4]), 'a/y': new Uint8Array([9, 9, 9, 9]) })).read);
    const x = files.open('a/x')!;
    expect([...(await x.read(1, 2))]).toEqual([2, 3]);
    expect([...(await x.read(3, 10))]).toEqual([4]);
    expect([...(await x.read(50, 2))]).toEqual([]);
  });

  test('lo que no existe es null: un archivo, una carpeta o una carpeta en vez de un archivo', async () => {
    const files = await romFiles(reader(ndsRom({ 'a/0/0/4': new Uint8Array([1]) })).read);
    for (const path of ['a/0/0/9', 'b/x', 'a/0', 'a/0/0/4/x', '']) expect(files.open(path), path).toBeNull();
  });

  test('una cabecera con tablas fuera de la ROM no es un sistema de archivos', async () => {
    const rom = new Uint8Array(0x200);
    rom.set([0xff, 0xff, 0xff, 0x7f], 0x44);
    await expect(romFiles(reader(rom).read)).rejects.toThrow(/sistema de archivos/);
    await expect(romFiles(reader(new Uint8Array(0x20)).read)).rejects.toThrow(/sistema de archivos/);
  });
});

describe('openNarc', () => {
  test('da cada archivo de dentro por su número', async () => {
    const archive = (await openNarc(reader(narcFile([new Uint8Array([1, 2]), new Uint8Array([]), new Uint8Array([3, 4, 5])])).read))!;
    expect(archive.count).toBe(3);
    expect([...(await archive.file(0))!]).toEqual([1, 2]);
    expect([...(await archive.file(1))!]).toEqual([]);
    expect([...(await archive.file(2))!]).toEqual([3, 4, 5]);
    for (const none of [3, -1, 1.5]) expect(await archive.file(none)).toBeNull();
  });

  // El de los sprites pesa unos 12 MB: de él solo se leen la tabla y lo que se pide.
  test('no lee el paquete entero', async () => {
    const { read, stats } = reader(narcFile([new Uint8Array(50_000), new Uint8Array([9])]));
    const archive = (await openNarc(read))!;
    expect([...(await archive.file(1))!]).toEqual([9]);
    expect(stats.bytes).toBeLessThan(1_000);
  });

  test('lo que no es un NARC es null', async () => {
    expect(await openNarc(reader(new Uint8Array([1, 2, 3, 4])).read)).toBeNull();
    expect(await openNarc(reader(ncgrFile(new Uint8Array(32))).read)).toBeNull();
    const cut = narcFile([new Uint8Array([1, 2, 3, 4])]);
    expect(await openNarc(reader(cut.slice(0, 0x1e)).read)).toBeNull();
  });
});

describe('drawTiles', () => {
  const colors = Array.from({ length: 16 }, (_, i): [number, number, number] => [i, i, i]);

  test('cada píxel, de su baldosa; el color 0 es transparente', () => {
    const tiles = new Uint8Array(4 * 32);
    tiles[3 * 32 + 2 * 4 + 2] = 0x50; // baldosa 3 (abajo a la derecha), fila 2, columna 5
    const rgba = drawTiles(tiles, colors, 16, 16)!;
    const at = ((8 + 2) * 16 + 8 + 5) * 4;
    expect([...rgba.subarray(at, at + 4)]).toEqual([5, 5, 5, 255]);
    expect(rgba.filter((v) => v !== 0)).toHaveLength(4);
  });

  test('sin baldosas o colores de sobra, null', () => {
    expect(drawTiles(new Uint8Array(127), colors, 16, 16)).toBeNull();
    expect(drawTiles(new Uint8Array(128), colors.slice(1), 16, 16)).toBeNull();
  });
});

describe('ncgr', () => {
  test('da las baldosas, de 4 bits por píxel', () => {
    const tiles = new Uint8Array(64).map((_, i) => i);
    expect([...ncgr(ncgrFile(tiles))!]).toEqual([...tiles]);
  });

  test('lo que no es un NCGR de 4 bits en baldosas es null', () => {
    expect(ncgr(nclrFile([0]))).toBeNull();
    const eight = ncgrFile(new Uint8Array(32));
    eight[0x1c] = 4; // 8 bits por píxel
    expect(ncgr(eight)).toBeNull();
    const rows = ncgrFile(new Uint8Array(32));
    rows[0x24] = 1; // por filas, como los sprites de combate
    expect(ncgr(rows)).toBeNull();
    expect(ncgr(ncgrFile(new Uint8Array(32)).slice(0, 0x40))).toBeNull(); // cortado
  });
});

describe('nclr', () => {
  test('pasa cada color de BGR555 a RGB de 8 bits, con el blanco a 255', () => {
    // Rojo puro, verde a la mitad, azul puro y blanco.
    expect(nclr(nclrFile([0x001f, 0x0200, 0x7c00, 0x7fff]))).toEqual([
      [255, 0, 0],
      [0, 132, 0],
      [0, 0, 255],
      [255, 255, 255],
    ]);
  });

  test('lo que no es un NCLR es null', () => {
    expect(nclr(narcFile([]))).toBeNull();
  });
});
