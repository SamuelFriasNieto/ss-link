// Lo último que se ha guardado dentro del juego, leído de la memoria de guardado del cartucho (ADR 0043). Solo se lee.
import type { Game } from '../game';
import { MemoryView } from '@ss-link/core';

/**
 * El cartucho tiene dos mitades, y el juego guarda cada vez en la que no es la última: si se corta, queda la otra. Cada
 * una empieza con los datos de la partida, los mismos del bloque que hay en la memoria pero sin su cabecera, y acaban en
 * un pie: cuántas veces se ha guardado (u32), lo que ocupan con el pie (u32), una marca, y el CRC de los datos (u16).
 * Platino lleva un contador más, el de la parte: sube en cada guardado, y el general solo cuando también se guardan las
 * cajas, así que las dos mitades pueden tener el mismo. Dónde va cada cosa lo dicen los datos del juego.
 */
export type Cartridge = Pick<Game, 'halves' | 'cartridgeSize' | 'footer'>;

/** CRC-16/CCITT, el que usa el juego. */
const CRC_TABLE = Uint16Array.from({ length: 256 }, (_, byte) => {
  let crc = byte << 8;
  for (let i = 0; i < 8; i++) crc = crc & 0x8000 ? (crc << 1) ^ 0x1021 : crc << 1;
  return crc;
});
export function crc16(bytes: Uint8Array): number {
  let crc = 0xffff;
  for (const byte of bytes) crc = ((crc << 8) & 0xffff) ^ CRC_TABLE[(crc >> 8) ^ byte];
  return crc;
}

/** ¿Hay en esa mitad un guardado entero? Uno a medio escribir no cuadra con su CRC. */
export function halfIsValid(sram: Uint8Array, at: number, { cartridgeSize, footer }: Cartridge): boolean {
  if (at + cartridgeSize > sram.length) return false;
  const dv = new DataView(sram.buffer, sram.byteOffset, sram.byteLength);
  const end = at + cartridgeSize - footer.size;
  return dv.getUint32(end + footer.length, true) === cartridgeSize && crc16(sram.subarray(at, end)) === dv.getUint16(end + footer.crc, true);
}

/**
 * Dónde empieza la mitad con el último guardado entero, o null si no hay. Como el juego, mira primero el contador general
 * y, si empatan, el de la parte.
 */
export function lastHalf(sram: Uint8Array, cartridge: Cartridge): number | null {
  const { halves, cartridgeSize, footer } = cartridge;
  const dv = new DataView(sram.buffer, sram.byteOffset, sram.byteLength);
  const count = (at: number, offset: number | undefined) => (offset === undefined ? 0 : dv.getUint32(at + cartridgeSize - footer.size + offset, true));
  // El CRC, solo de las que hagan falta: si la última cuadra, no se mira la otra.
  return halves.filter((at) => at + cartridgeSize <= sram.length)
    .sort((a, b) => count(b, footer.count) - count(a, footer.count) || count(b, footer.partCount) - count(a, footer.partCount))
    .find((at) => halfIsValid(sram, at, cartridge)) ?? null;
}

/** El último guardado entero, con las mismas posiciones que el bloque de la partida (que aquí está en 0), o null si no hay. */
export function lastSaved(sram: Uint8Array, game: Cartridge & Pick<Game, 'blockHeader'>): MemoryView | null {
  const last = lastHalf(sram, game);
  if (last === null) return null;
  // La cabecera del bloque no se guarda.
  const block = new Uint8Array(game.blockHeader + game.cartridgeSize);
  block.set(sram.subarray(last, last + game.cartridgeSize), game.blockHeader);
  return new MemoryView({ name: 'save', base: 0, size: block.length }, block);
}
