// Las cabeceras de un cartucho de 3DS: dónde está el juego dentro del archivo.
import type { RomReader } from '@ss-link/core';

/** Las cabeceras miden sus posiciones en bloques de este tamaño. */
export const UNIT = 0x200;
/** Del cartucho (NCSD): su marca, y dónde empieza el juego. */
const CARTRIDGE = { size: 0x200, magic: 0x100, game: 0x120 } as const;
/** Del juego (NCCH). */
const GAME = { size: 0x408, magic: 0x100 } as const;

export const view = (bytes: Uint8Array) => new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
export const ascii = (bytes: Uint8Array, at: number, length: number) => String.fromCharCode(...bytes.subarray(at, at + length)).replace(/\0+$/, '');

export interface Game {
  /** Dónde empieza en el archivo. */
  at: number;
  header: Uint8Array;
}

export async function openGame(rom: RomReader): Promise<Game | null> {
  const cartridge = await rom.read(0, CARTRIDGE.size);
  if (cartridge.length < CARTRIDGE.size || ascii(cartridge, CARTRIDGE.magic, 4) !== 'NCSD') return null;
  const at = view(cartridge).getUint32(CARTRIDGE.game, true) * UNIT;
  const header = await rom.read(at, GAME.size);
  return header.length === GAME.size && ascii(header, GAME.magic, 4) === 'NCCH' ? { at, header } : null;
}
