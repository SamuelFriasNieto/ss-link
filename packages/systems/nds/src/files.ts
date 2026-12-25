// Los archivos de una ROM de DS y los formatos de Nintendo que llevan dentro (ADR 0035): el sistema de archivos de la
// ROM (NitroFS), los paquetes NARC, las imágenes NCGR y las paletas NCLR. No saben nada de ningún juego. Todo se lee a
// trozos: hay paquetes de muchos megas de los que solo hacen falta unos pocos archivos.
import type { RomReader } from '@ss-link/core';

const HEADER_SIZE = 0x50;
/** Dónde dice la cabecera que están las tablas de nombres (FNT) y de sitios (FAT): posición y tamaño de cada una. */
const TABLES = { fnt: 0x40, fat: 0x48 };
/** Más grandes no las hay en una ROM de DS: unos pocos miles de archivos. */
const MAX_TABLE = 1 << 20;
const ROOT = 0xf000;

const dv = (b: Uint8Array) => new DataView(b.buffer, b.byteOffset, b.byteLength);
const text = (b: Uint8Array, at: number, length: number) => String.fromCharCode(...b.subarray(at, at + length));
const magic = (b: Uint8Array, at: number) => text(b, at, 4);

/** Un trozo como si fuera un archivo: lo que se lee no se sale de él. */
const slice = (rom: RomReader, start: number, size: number): RomReader => ({
  read: async (offset, length) => (offset >= size ? new Uint8Array(0) : rom.read(start + offset, Math.min(length, size - offset))),
});

export interface RomFiles {
  /** El archivo con esa ruta (`a/0/0/4`), para leerlo a trozos, o null si no existe. */
  open(path: string): RomReader | null;
}

/** El sistema de archivos de la ROM: de entrada solo lee la cabecera y sus dos tablas. */
export async function romFiles(rom: RomReader): Promise<RomFiles> {
  const bad = () => new Error('La ROM no tiene un sistema de archivos de DS');
  const header = await rom.read(0, HEADER_SIZE);
  if (header.length < HEADER_SIZE) throw bad();
  const table = async (at: number) => {
    const size = dv(header).getUint32(at + 4, true);
    if (size < 8 || size > MAX_TABLE) throw bad();
    const bytes = await rom.read(dv(header).getUint32(at, true), size);
    if (bytes.length !== size) throw bad();
    return bytes;
  };
  const fnt = await table(TABLES.fnt);
  const names = dv(fnt);
  const fat = dv(await table(TABLES.fat));

  /** Lo que hay en un directorio con ese nombre: el número de un archivo, el id de otro directorio, o null. */
  const find = (dirId: number, name: string): { file: number } | { dir: number } | null => {
    const entry = (dirId - ROOT) * 8;
    if (entry < 0 || entry + 8 > fnt.length) return null;
    let at = names.getUint32(entry, true);
    let file = names.getUint16(entry + 4, true);
    // Cada nombre lleva delante su longitud; con el bit alto, es un directorio y detrás va su id. Un 0 cierra la lista.
    while (at < fnt.length && fnt[at] !== 0) {
      const isDir = (fnt[at] & 0x80) !== 0;
      const length = fnt[at] & 0x7f;
      const after = at + 1 + length;
      const found = text(fnt, at + 1, length) === name;
      if (isDir && after + 2 > fnt.length) return null;
      if (found) return isDir ? { dir: names.getUint16(after, true) } : { file };
      if (!isDir) file++;
      at = isDir ? after + 2 : after;
    }
    return null;
  };

  return {
    open(path) {
      const parts = path.split('/');
      const name = parts.pop()!;
      let dir = ROOT;
      for (const part of parts) {
        const next = find(dir, part);
        if (!next || !('dir' in next)) return null;
        dir = next.dir;
      }
      const found = find(dir, name);
      if (!found || !('file' in found) || (found.file + 1) * 8 > fat.byteLength) return null;
      const start = fat.getUint32(found.file * 8, true);
      const end = fat.getUint32(found.file * 8 + 4, true);
      return end < start ? null : slice(rom, start, end - start);
    },
  };
}

export interface Narc {
  count: number;
  /** El archivo de dentro con ese número, o null si no lo hay. */
  file(index: number): Promise<Uint8Array | null>;
}

/** Un paquete NARC: varios archivos numerados en uno. Lee su tabla y después solo lo que se pide. Null si no lo es. */
export async function openNarc(rom: RomReader): Promise<Narc | null> {
  const head = await rom.read(0, 0x1c);
  if (head.length < 0x1c || magic(head, 0) !== 'NARC' || magic(head, 0x10) !== 'BTAF') return null;
  const count = dv(head).getUint16(0x18, true);
  const table = await rom.read(0x1c, count * 8);
  const namesAt = 0x10 + dv(head).getUint32(0x14, true);
  const names = await rom.read(namesAt, 8);
  if (table.length < count * 8 || names.length < 8 || magic(names, 0) !== 'BTNF') return null;
  const dataAt = namesAt + dv(names).getUint32(4, true);
  if (magic(await rom.read(dataAt, 4), 0) !== 'GMIF') return null;
  const places = dv(table);
  return {
    count,
    async file(index) {
      if (!Number.isInteger(index) || index < 0 || index >= count) return null;
      const start = places.getUint32(index * 8, true);
      const size = places.getUint32(index * 8 + 4, true) - start;
      if (size < 0) return null;
      const bytes = await rom.read(dataAt + 8 + start, size);
      return bytes.length === size ? bytes : null;
    },
  };
}

/**
 * Las baldosas de una imagen NCGR de 4 bits por píxel: 8×8 píxeles en 32 bytes cada una, dos píxeles por byte (el de la
 * izquierda, en los bits bajos). Cómo se colocan lo sabe quien la usa: muchas no dicen su tamaño. Null si no lo es, o si
 * va por filas en vez de en baldosas.
 */
export function ncgr(bytes: Uint8Array): Uint8Array | null {
  if (bytes.length < 0x30 || magic(bytes, 0) !== 'RGCN' || magic(bytes, 0x10) !== 'RAHC') return null;
  const v = dv(bytes);
  const fourBits = v.getUint32(0x1c, true) === 3;
  const byRows = (v.getUint32(0x24, true) & 0xff) === 1;
  const size = v.getUint32(0x28, true);
  const at = 0x18 + v.getUint32(0x2c, true);
  return fourBits && !byRows && at + size <= bytes.length ? bytes.subarray(at, at + size) : null;
}

const TILE = 8;
const TILE_BYTES = (TILE * TILE) / 2;

/**
 * Pinta en RGBA una imagen de ese tamaño con las primeras de esas baldosas (`ncgr`), por filas, y una paleta de 16 colores.
 * El color 0 es el fondo: transparente. Null si faltan baldosas o colores.
 */
export function drawTiles(tiles: Uint8Array, colors: readonly (readonly [number, number, number])[], width: number, height: number): Uint8Array | null {
  if (tiles.length < (width * height) / 2 || colors.length !== 16) return null;
  const rgba = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const tile = Math.floor(y / TILE) * (width / TILE) + Math.floor(x / TILE);
      const inTile = (y % TILE) * TILE + (x % TILE);
      const color = (tiles[tile * TILE_BYTES + (inTile >> 1)] >> ((inTile & 1) * 4)) & 0xf;
      if (color) rgba.set([...colors[color], 255], (y * width + x) * 4);
    }
  return rgba;
}

/** Una paleta NCLR, como colores RGB de 8 bits. Null si no lo es. */
export function nclr(bytes: Uint8Array): [number, number, number][] | null {
  if (bytes.length < 0x28 || magic(bytes, 0) !== 'RLCN' || magic(bytes, 0x10) !== 'TTLP') return null;
  const v = dv(bytes);
  const size = v.getUint32(0x20, true);
  const at = 0x18 + v.getUint32(0x24, true);
  if (at + size > bytes.length) return null;
  const to8 = (c: number) => (c << 3) | (c >>> 2);
  return Array.from({ length: size >>> 1 }, (_, i) => {
    const c = v.getUint16(at + i * 2, true);
    return [to8(c & 31), to8((c >>> 5) & 31), to8((c >>> 10) & 31)];
  });
}
