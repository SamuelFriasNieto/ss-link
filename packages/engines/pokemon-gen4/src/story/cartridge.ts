// Lo último que se ha guardado dentro del juego, leído de la memoria de guardado del cartucho (ADR 0043). Solo se lee.
import { type Game, game } from '../game';
import { MemoryView } from '@ss-link/core';

/**
 * El cartucho tiene dos mitades, y el juego guarda cada vez en la que no es la última: si se corta, queda la otra. Cada
 * una empieza con los datos de la partida, los mismos del bloque que hay en la memoria pero sin su cabecera, y acaban en
 * un pie: cuántas veces se ha guardado (u32), lo que ocupan con el pie (u32), una marca, y el CRC de los datos (u16).
 * Es igual en todas las versiones de HG/SS. Comprobado con partidas de SoulSilver España.
 */
const SIZE = game.cartridgeSize;
/** Lo que ocupa en la memoria la cabecera del bloque, que no se guarda. */
const BLOCK_HEADER = game.blockHeader;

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

/** Dónde empieza la mitad con el último guardado entero, o null si no hay. */
export function lastHalf(sram: Uint8Array, { halves, cartridgeSize, footer }: Pick<Game, 'halves' | 'cartridgeSize' | 'footer'>): number | null {
  const dv = new DataView(sram.buffer, sram.byteOffset, sram.byteLength);
  const saves = halves.filter((at) => at + cartridgeSize <= sram.length)
    .map((at) => ({ at, end: at + cartridgeSize - footer.size }))
    .filter(({ end }) => dv.getUint32(end + footer.length, true) === cartridgeSize)
    .sort((a, b) => dv.getUint32(b.end + footer.count, true) - dv.getUint32(a.end + footer.count, true));
  // Uno a medio escribir no cuadra con su CRC: aún vale el anterior.
  return saves.find(({ at, end }) => crc16(sram.subarray(at, end)) === dv.getUint16(end + footer.crc, true))?.at ?? null;
}

/** El último guardado entero, con las mismas posiciones que el bloque de la partida (que aquí está en 0), o null si no hay. */
export function lastSaved(sram: Uint8Array): MemoryView | null {
  const last = lastHalf(sram, game);
  if (last === null) return null;
  const block = new Uint8Array(BLOCK_HEADER + SIZE);
  block.set(sram.subarray(last, last + SIZE), BLOCK_HEADER);
  return new MemoryView({ name: 'save', base: 0, size: block.length }, block);
}
