import type { RomReader } from '@ss-link/core';
import { narcFile, ndsRom } from '@ss-link/system-nds/testing';

const EMPTY = new Uint8Array(0);

/** Un paquete de `count` archivos, vacíos salvo esos. */
export const archive = (count: number, files: Record<number, Uint8Array>) => narcFile(Array.from({ length: count }, (_, i) => files[i] ?? EMPTY));

/** Los datos de una especie que se usan: cuántas formas tiene y dónde están las cosas de la primera. */
export function personal({ forms = 1, data = 0, icon = 0, sameIcon = false } = {}): Uint8Array {
  const bytes = new Uint8Array(60);
  bytes.set([data & 0xff, data >> 8, icon & 0xff, icon >> 8, forms, sameIcon ? 0x87 : 7], 0x1c);
  return bytes;
}

/** Una ROM de mentira con esos paquetes, y cuántos trozos se han leído de ella. */
export function fakeRom(archives: Record<string, Uint8Array>): { reader: RomReader; reads: number[] } {
  const bytes = ndsRom(archives, 'IRAS');
  const reads: number[] = [];
  return { reader: { read: async (o, n) => (reads.push(n), bytes.slice(o, o + n)) }, reads };
}

/** Esa ROM, que falla al leerse hasta que se arregla. */
export function flaky(rom: RomReader): { reader: RomReader; fix(): void } {
  let broken = true;
  return { reader: { read: async (o, n) => (broken ? Promise.reject(new Error('disco')) : rom.read(o, n)) }, fix: () => void (broken = false) };
}
