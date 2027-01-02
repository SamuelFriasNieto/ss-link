// Lo último que se ha guardado dentro del juego, leído de la memoria de guardado del cartucho (ADR 0043). Solo se lee.
import { savedGame } from '../game';

const { copies, sectors, sector, data, footer, mark, sizes } = savedGame;

export interface SavedCopy {
  /** Cuántas veces se había guardado. */
  count: number;
  /** Los dos bloques de la partida, como están en la memoria. */
  block1: Uint8Array;
  block2: Uint8Array;
}

const viewOf = (bytes: Uint8Array) => new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

/** La suma de un trozo: la de sus palabras, y luego la de sus dos mitades. */
export function sectorSum(bytes: Uint8Array): number {
  const dv = viewOf(bytes);
  let sum = 0;
  for (let at = 0; at < bytes.length; at += 4) sum = (sum + dv.getUint32(at, true)) >>> 0;
  return ((sum >>> 16) + sum) & 0xffff;
}

/** La copia que empieza en ese sector, o null si no está entera: con el guardado a medias, algún trozo falta, no cuadra o es de otra vez. */
export function readCopy(sram: Uint8Array, first: number): SavedCopy | null {
  if (sram.length < (first + sectors) * sector) return null;
  const parts: Uint8Array[] = [];
  let count: number | null = null;
  for (let i = 0; i < sectors; i++) {
    const bytes = sram.subarray((first + i) * sector, (first + i + 1) * sector);
    const dv = viewOf(bytes);
    const id = dv.getUint16(footer.id, true);
    const times = dv.getUint32(footer.count, true);
    if (dv.getUint32(footer.mark, true) !== mark || id >= sectors || parts[id] || times !== (count ??= times)) return null;
    if (sectorSum(bytes.subarray(0, sizes[id])) !== dv.getUint16(footer.sum, true)) return null;
    parts[id] = bytes.subarray(0, sizes[id]);
  }
  const block1 = new Uint8Array(data * 4);
  for (let i = 0; i < 4; i++) block1.set(parts[i + 1], i * data);
  return { count: count!, block1, block2: new Uint8Array(parts[0]) };
}

/** ¿Se guardó `a` después de `b`? El contador da la vuelta. */
const later = (a: number, b: number) => (a - b) << 0 > 0;

/** La copia entera que se guardó la última, o null si no hay ninguna. */
export function lastSaved(sram: Uint8Array): SavedCopy | null {
  const [a, b] = copies.map((first) => readCopy(sram, first));
  return a && b ? (later(b.count, a.count) ? b : a) : (a ?? b);
}
