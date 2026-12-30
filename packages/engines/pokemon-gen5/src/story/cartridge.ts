// Lo último que se ha guardado dentro del juego, leído de la memoria de guardado del cartucho (ADR 0043). Solo se lee.
import { crc16 } from '@ss-link/family-pokemon';
import { program } from '../game';

/**
 * El cartucho lleva dos copias seguidas de la partida, y el juego escribe las dos en cada guardado: si se corta, queda la
 * otra. Una copia son 69 bloques, cada uno con su suma detrás, y un pie con las de todos (u16, en orden), cuántas veces se ha
 * guardado (u32), lo que ocupa la copia (u32), una marca y la suma de esa tabla (u16).
 */
const { copies, copySize, footer, blocks } = program.cartridge;

/** ¿Hay ahí un guardado entero? Se miran el pie y los bloques que se leen: con uno a medio escribir, no cuadra alguno. */
export function copyIsValid(sram: Uint8Array, at: number): boolean {
  if (at + copySize > sram.length) return false;
  const dv = new DataView(sram.buffer, sram.byteOffset, sram.byteLength);
  const end = at + footer.at;
  const sum = (from: number, size: number) => crc16(sram.subarray(at + from, at + from + size));
  return (
    dv.getUint32(end + footer.length, true) === copySize &&
    sum(footer.at, footer.sums) === dv.getUint16(end + footer.crc, true) &&
    blocks.every((b) => sum(b.at, b.size) === dv.getUint16(end + b.index * 2, true))
  );
}

/** Dónde empieza la copia entera que se ha guardado más veces, o null si no hay ninguna. */
export function lastCopy(sram: Uint8Array): number | null {
  const dv = new DataView(sram.buffer, sram.byteOffset, sram.byteLength);
  const count = (at: number) => dv.getUint32(at + footer.at + footer.count, true);
  return copies.filter((at) => copyIsValid(sram, at)).sort((a, b) => count(b) - count(a))[0] ?? null;
}

/** El último guardado entero, con la misma forma que la copia que hay en la memoria, o null si no hay. */
export function lastSaved(sram: Uint8Array): Uint8Array | null {
  const at = lastCopy(sram);
  return at === null ? null : sram.slice(at, at + program.save.size);
}
