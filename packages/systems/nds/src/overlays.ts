// Los trozos de código («overlays») que un juego de DS carga y descarga mientras funciona, leídos de su ROM (ADR 0044).
// Casi siempre van comprimidos. No sabe de ningún juego. Lo que no cuadra es null, nunca basura.
import type { RomReader } from '@ss-link/core';

/** Dónde dice la cabecera que están la tabla de archivos y la de trozos de código del ARM9. */
const HEADER = { size: 0x58, fat: 0x48, overlays: 0x50 };
/** Cada trozo en su tabla: su número, dónde lo carga el juego, qué archivo es y cómo va. */
const ENTRY = { size: 32, id: 0, base: 4, file: 24, flags: 28 };
const COMPRESSED = 0x01000000;
/** La memoria principal de la consola: nada de lo que se carga en ella es más grande. */
const MAX_SIZE = 0x400000;
const MAX_TABLE = 1 << 16;
const FOOTER = 8;

const dv = (b: Uint8Array) => new DataView(b.buffer, b.byteOffset, b.byteLength);

export interface Overlay {
  /** Dónde lo carga el juego. */
  base: number;
  code: Uint8Array;
}

export async function openOverlay(rom: RomReader, id: number): Promise<Overlay | null> {
  const exactly = async (offset: number, length: number) => {
    const bytes = await rom.read(offset, length);
    return bytes.length === length ? bytes : null;
  };
  const header = await exactly(0, HEADER.size);
  if (!header) return null;
  const [tableAt, tableSize, fatAt, fatSize] = [HEADER.overlays, HEADER.overlays + 4, HEADER.fat, HEADER.fat + 4].map((at) => dv(header).getUint32(at, true));
  const table = tableSize > 0 && tableSize <= MAX_TABLE ? await exactly(tableAt, tableSize) : null;
  if (!table) return null;
  for (let at = 0; at + ENTRY.size <= table.length; at += ENTRY.size) {
    const entry = dv(table.subarray(at, at + ENTRY.size));
    if (entry.getUint32(ENTRY.id, true) !== id) continue;
    const file = entry.getUint32(ENTRY.file, true);
    const place = (file + 1) * 8 <= fatSize ? await exactly(fatAt + file * 8, 8) : null;
    if (!place) return null;
    const start = dv(place).getUint32(0, true);
    const size = dv(place).getUint32(4, true) - start;
    const bytes = size > 0 && size <= MAX_SIZE ? await exactly(start, size) : null;
    if (!bytes) return null;
    const code = entry.getUint32(ENTRY.flags, true) & COMPRESSED ? decompress(bytes) : bytes;
    return code && { base: entry.getUint32(ENTRY.base, true), code };
  }
  return null;
}

/**
 * Nintendo comprime el código de atrás adelante, para poder descomprimirlo en su sitio. Los 8 últimos bytes dicen cuánto
 * ocupa lo comprimido (con ellos y el relleno), cuánto de eso es cola, y cuánto crece. Lo de delante va tal cual.
 */
export function decompress(packed: Uint8Array): Uint8Array | null {
  if (packed.length < FOOTER) return null;
  const sizes = dv(packed).getUint32(packed.length - 8, true);
  const grows = dv(packed).getUint32(packed.length - 4, true);
  if (grows === 0) return packed;
  const [used, tail] = [sizes & 0xffffff, sizes >>> 24];
  if (used > packed.length || tail < FOOTER || tail > used || packed.length + grows > MAX_SIZE) return null;
  const out = new Uint8Array(packed.length + grows);
  out.set(packed);
  const stop = packed.length - used;
  let from = packed.length - tail;
  let to = out.length;
  while (from > stop) {
    const flags = packed[--from];
    for (let bit = 0x80; bit > 0 && from > stop; bit >>= 1) {
      if (!(flags & bit)) {
        if (to <= stop) return null;
        out[--to] = packed[--from];
        continue;
      }
      if (from - 2 < stop) return null;
      const [high, low] = [packed[--from], packed[--from]];
      const distance = (((high & 0xf) << 8) | low) + 3;
      for (let left = (high >> 4) + 3; left > 0; left--) {
        if (to <= stop || to - 1 + distance >= out.length) return null;
        to--;
        out[to] = out[to + distance];
      }
    }
  }
  return to === stop ? out : null;
}
