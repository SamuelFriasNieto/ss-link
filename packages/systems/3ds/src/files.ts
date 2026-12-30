// Los archivos de una ROM de 3DS y los formatos de Nintendo que llevan dentro: el sistema de archivos (RomFS), los paquetes
// GARC, la compresión LZ11 y las imágenes con paleta. No saben nada de ningún juego. La ROM ocupa 2 GB: se lee a trozos.
import type { RomReader } from '@ss-link/core';
import { ascii, openGame, UNIT, view } from './cartridge';

/** Dónde dice la cabecera del juego (NCCH) que empiezan sus archivos. */
const ROMFS = 0x1b0;
/** Delante de los archivos van las huellas; lo que las cuenta. */
const HASHES = 0x1000;
/** La cabecera: dónde están y cuánto ocupan la tabla de carpetas y la de archivos, y dónde empiezan los datos. */
const HEADER = { size: 0x28, dirs: 0x0c, files: 0x1c, data: 0x24 } as const;
/** En una carpeta: la siguiente de su misma carpeta, la primera de dentro, su primer archivo y su nombre. */
const DIR = { size: 0x18, next: 0x04, dirs: 0x08, files: 0x0c, nameSize: 0x14 } as const;
/** En un archivo: el siguiente de su carpeta, dónde está, cuánto ocupa y su nombre. */
const FILE = { size: 0x20, next: 0x04, at: 0x08, length: 0x10, nameSize: 0x1c } as const;
/** Más grandes no las hay: Pokémon X e Y, con 650 archivos, no llegan a 40 KB. */
const MAX_TABLE = 1 << 24;

/** Un trozo como si fuera un archivo: lo que se lee no se sale de él. */
const slice = (rom: RomReader, start: number, size: number): RomReader => ({
  read: async (offset, length) => (offset >= size ? new Uint8Array(0) : rom.read(start + offset, Math.min(length, size - offset))),
});

/** Lee justo esos bytes, o null si no están todos. */
async function exactly(rom: RomReader, at: number, length: number): Promise<Uint8Array | null> {
  const bytes = await rom.read(at, length);
  return bytes.length === length ? bytes : null;
}

export interface RomFiles {
  /** El archivo con esa ruta (`a/0/7/2`), para leerlo a trozos, o null si no existe. */
  open(path: string): RomReader | null;
}

/** El sistema de archivos del juego: de entrada solo lee las cabeceras y sus dos tablas. Null si no lo tiene. */
export async function romFiles(rom: RomReader): Promise<RomFiles | null> {
  const game = await openGame(rom);
  const at = game && view(game.header).getUint32(ROMFS, true) * UNIT;
  if (!game || !at) return null;
  const start = game.at + at + HASHES;
  const header = await exactly(rom, start, HEADER.size);
  if (!header || view(header).getUint32(0, true) !== HEADER.size) return null;
  const table = async (field: number) => {
    const size = view(header).getUint32(field + 4, true);
    return size > MAX_TABLE ? null : exactly(rom, start + view(header).getUint32(field, true), size);
  };
  const [dirs, files] = [await table(HEADER.dirs), await table(HEADER.files)];
  if (!dirs || !files) return null;
  const data = start + view(header).getUint32(HEADER.data, true);

  /** De una lista enlazada de carpetas o de archivos, el que se llama así; null si se acaba. */
  const find = (entries: Uint8Array, kind: { size: number; next: number; nameSize: number }, first: number, name: string): number | null => {
    const v = view(entries);
    // Cada una ocupa al menos `size`: si salen más de las que caben, la lista da vueltas.
    for (let entry = first, left = entries.length / kind.size; left >= 1 && entry + kind.size <= entries.length; left--) {
      const length = v.getUint32(entry + kind.nameSize, true);
      const nameAt = entry + kind.size;
      if (
        length === name.length * 2 &&
        nameAt + length <= entries.length &&
        [...name].every((_, i) => v.getUint16(nameAt + i * 2, true) === name.charCodeAt(i))
      )
        return entry;
      entry = v.getUint32(entry + kind.next, true);
    }
    return null;
  };

  return {
    open(path) {
      const parts = path.split('/');
      const name = parts.pop()!;
      if (dirs.length < DIR.size) return null;
      let dir = 0;
      for (const part of parts) {
        const next = find(dirs, DIR, view(dirs).getUint32(dir + DIR.dirs, true), part);
        if (next === null) return null;
        dir = next;
      }
      const file = find(files, FILE, view(dirs).getUint32(dir + DIR.files, true), name);
      if (file === null) return null;
      const u64 = (field: number) => Number(view(files).getBigUint64(file + field, true));
      return slice(rom, data + u64(FILE.at), u64(FILE.length));
    },
  };
}

export interface Garc {
  count: number;
  /** El archivo de dentro con ese número (el primero, si son varios en uno), o null si no lo hay. */
  file(index: number): Promise<Uint8Array | null>;
}

/** Un paquete GARC: varios archivos numerados en uno. Lee sus tablas y después solo lo que se pide. Null si no lo es. */
export async function openGarc(rom: RomReader): Promise<Garc | null> {
  const head = await exactly(rom, 0, 0x1c);
  if (!head || ascii(head, 0, 4) !== 'CRAG') return null;
  const dataAt = view(head).getUint32(0x10, true);
  /** Una de sus dos tablas, sin los 12 bytes con que empiezan: su nombre, lo que ocupa y cuántos hay. */
  const table = async (at: number, magic: string) => {
    const start = await exactly(rom, at, 12);
    if (!start || ascii(start, 0, 4) !== magic) return null;
    const size = view(start).getUint32(4, true);
    const body = size < 12 || size > MAX_TABLE ? null : await exactly(rom, at + 12, size - 12);
    return body && { count: view(start).getUint16(8, true), body: view(body), next: at + size };
  };
  const places = await table(view(head).getUint32(4, true), 'OTAF');
  const entries = places && (await table(places.next, 'BTAF'));
  if (!entries || places.body.byteLength < places.count * 4) return null;
  return {
    count: places.count,
    async file(index) {
      if (!Number.isInteger(index) || index < 0 || index >= places.count) return null;
      // Delante va qué partes tiene, un bit por cada una; detrás, de cada parte, dónde empieza, dónde acaba y cuánto ocupa.
      const entry = places.body.getUint32(index * 4, true);
      if (entry + 16 > entries.body.byteLength || entries.body.getUint32(entry, true) === 0) return null;
      return exactly(rom, dataAt + entries.body.getUint32(entry + 4, true), entries.body.getUint32(entry + 12, true));
    },
  };
}

const LZ11 = 0x11;

/** Descomprime un archivo LZ11. Null si no lo es o no cuadra. */
export function lz11(bytes: Uint8Array): Uint8Array | null {
  if (bytes.length < 4 || bytes[0] !== LZ11) return null;
  const out = new Uint8Array(bytes[1] | (bytes[2] << 8) | (bytes[3] << 16));
  let [at, to] = [4, 0];
  while (to < out.length) {
    const flags = bytes[at++];
    for (let bit = 7; bit >= 0 && to < out.length; bit--) {
      if (at >= bytes.length) return null;
      if (!((flags >> bit) & 1)) {
        out[to++] = bytes[at++];
        continue;
      }
      // Cuántos se repiten y desde cuántos atrás. El primer medio byte dice en cuántos bits va la cantidad.
      const kind = bytes[at] >> 4;
      const extra = kind === 0 ? 1 : kind === 1 ? 2 : 0;
      if (at + extra + 2 > bytes.length) return null;
      let length = kind > 1 ? kind : bytes[at] & 0xf;
      for (let i = 1; i <= extra; i++) length = (length << 8) | bytes[at + i];
      if (extra) length >>= 4;
      length += kind === 0 ? 0x11 : kind === 1 ? 0x111 : 1;
      const back = (((bytes[at + extra] & 0xf) << 8) | bytes[at + extra + 1]) + 1;
      at += extra + 2;
      if (back > to || to + length > out.length) return null;
      for (let i = 0; i < length; i++, to++) out[to] = out[to - back];
    }
  }
  return out;
}

const FOOTER = 0x28;
/** Lo primero de una imagen con paleta; las demás empiezan por sus puntos. */
const WITH_PALETTE = 2;
const TILE = 8;

/**
 * Pinta en RGBA una imagen (CLIM) con paleta: cuántos colores, los colores y los puntos, de 4 bits, o de 8 si son más de 16.
 * Se guarda en una de lados potencia de 2, en baldosas de 8×8 con los puntos en zigzag. Null si no es así o está cortada.
 */
export function paletteBitmap(bytes: Uint8Array): { width: number; height: number; rgba: Uint8Array } | null {
  const footer = bytes.length - FOOTER;
  if (footer < 4 || ascii(bytes, footer, 4) !== 'CLIM' || ascii(bytes, footer + 0x14, 4) !== 'imag') return null;
  const v = view(bytes);
  const [width, height] = [v.getUint16(footer + 0x1c, true), v.getUint16(footer + 0x1e, true)];
  const colors = v.getUint16(2, true);
  const side = (n: number) => Math.max(TILE, 2 ** Math.ceil(Math.log2(n)));
  const stored = side(width);
  const wide = colors > 16;
  const pixels = 4 + colors * 2;
  if (v.getUint16(0, true) !== WITH_PALETTE || !width || !height || pixels + (stored * side(height)) / (wide ? 1 : 2) > footer) return null;
  const to8 = (c: number) => (c << 3) | (c >>> 2);
  const rgba = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      let n = (Math.floor(y / TILE) * (stored / TILE) + Math.floor(x / TILE)) * TILE * TILE;
      for (let b = 0; b < 3; b++) n += (((x >> b) & 1) << (2 * b)) | (((y >> b) & 1) << (2 * b + 1));
      const color = wide ? bytes[pixels + n] : (bytes[pixels + (n >> 1)] >> ((~n & 1) * 4)) & 0xf;
      const c = color < colors ? v.getUint16(4 + color * 2, true) : 0;
      if (c & 1) rgba.set([to8(c >> 11), to8((c >> 6) & 31), to8((c >> 1) & 31), 255], (y * width + x) * 4);
    }
  return { width, height, rgba };
}
