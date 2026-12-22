// Lo último que se ha guardado dentro del juego, leído de la memoria de guardado del cartucho (ADR 0043). Solo se lee.
import { game } from '../game';
import { MemoryView } from '@ss-link/core';

/**
 * El cartucho tiene dos mitades, y el juego guarda cada vez en la que no es la última: si se corta, queda la otra. Cada
 * una empieza con los datos de la partida, los mismos del bloque que hay en la memoria pero sin su cabecera, y acaban en
 * un pie: cuántas veces se ha guardado (u32), lo que ocupan con el pie (u32), una marca, y el CRC de los datos (u16).
 * Es igual en todas las versiones de HG/SS. Comprobado con partidas de SoulSilver España.
 */
const HALVES = game.halves;
const SIZE = game.cartridgeSize;
const FOOTER = game.footer;
/** Lo que ocupa en la memoria la cabecera del bloque, que no se guarda. */
const BLOCK_HEADER = game.blockHeader;

/** CRC-16/CCITT, el que usa el juego. */
const CRC_TABLE = Uint16Array.from({ length: 256 }, (_, byte) => {
  let crc = byte << 8;
  for (let i = 0; i < 8; i++) crc = crc & 0x8000 ? (crc << 1) ^ 0x1021 : crc << 1;
  return crc;
});
function crc16(bytes: Uint8Array): number {
  let crc = 0xffff;
  for (const byte of bytes) crc = ((crc << 8) & 0xffff) ^ CRC_TABLE[(crc >> 8) ^ byte];
  return crc;
}

/** El último guardado entero, con las mismas posiciones que el bloque de la partida (que aquí está en 0), o null si no hay. */
export function lastSaved(sram: Uint8Array): MemoryView | null {
  const dv = new DataView(sram.buffer, sram.byteOffset, sram.byteLength);
  const saves = HALVES.filter((at) => at + SIZE <= sram.length)
    .map((at) => ({ at, footer: at + SIZE - FOOTER.size }))
    .filter(({ footer }) => dv.getUint32(footer + FOOTER.length, true) === SIZE)
    .sort((a, b) => dv.getUint32(b.footer + FOOTER.count, true) - dv.getUint32(a.footer + FOOTER.count, true));
  // Uno a medio escribir no cuadra con su CRC: aún vale el anterior.
  const last = saves.find(({ at, footer }) => crc16(sram.subarray(at, footer)) === dv.getUint16(footer + FOOTER.crc, true));
  if (!last) return null;
  const block = new Uint8Array(BLOCK_HEADER + SIZE);
  block.set(sram.subarray(last.at, last.at + SIZE), BLOCK_HEADER);
  return new MemoryView({ name: 'save', base: 0, size: block.length }, block);
}
