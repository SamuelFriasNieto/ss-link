// El código principal (ARM9) de un juego de DS, leído de su ROM y descomprimido: el que el juego tiene siempre en
// memoria, con sus tablas de datos fijas. No sabe de ningún juego. Lo que no cuadra es null, nunca basura.
import type { RomReader } from '@ss-link/core';
import { decompress, type Overlay } from './overlays';

/** Dónde dice la cabecera que está el código: posición en la ROM, dónde se carga y tamaño. */
const HEADER = { size: 0x30, offset: 0x20, load: 0x28, length: 0x2c };
/** La memoria principal de la consola: nada de lo que se carga en ella es más grande. */
const MAX_SIZE = 0x400000;
/**
 * Los parámetros del código (`ModuleParams` del SDK de Nintendo) terminan en esta marca. Su sexta palabra, dos antes de
 * la marca, dice hasta dónde va comprimido (`compressed_static_end`, en la dirección del juego), o 0 si no lo va.
 */
const MAGIC = [0xdec00621, 0x2106c0de];
const COMPRESSED_END = -0x08;

const dv = (b: Uint8Array) => new DataView(b.buffer, b.byteOffset, b.byteLength);

export async function openArm9(rom: RomReader): Promise<Overlay | null> {
  const header = await rom.read(0, HEADER.size);
  if (header.length < HEADER.size) return null;
  const [offset, base, size] = [HEADER.offset, HEADER.load, HEADER.length].map((at) => dv(header).getUint32(at, true));
  if (size === 0 || size > MAX_SIZE) return null;
  const packed = await rom.read(offset, size);
  if (packed.length !== size) return null;
  const end = compressedEnd(packed);
  if (end === 0) return { base, code: packed };
  const used = end - base;
  if (used <= 0 || used > size) return null;
  const front = decompress(packed.subarray(0, used));
  if (!front) return null;
  const code = new Uint8Array(front.length + size - used);
  code.set(front);
  code.set(packed.subarray(used), front.length);
  return { base, code };
}

/** Hasta dónde va comprimido, según sus parámetros, o 0 si no lo va o no los tiene. */
function compressedEnd(code: Uint8Array): number {
  const view = dv(code);
  for (let at = 0; at + 8 <= code.length; at += 4) {
    if (view.getUint32(at, true) !== MAGIC[0] || view.getUint32(at + 4, true) !== MAGIC[1]) continue;
    return at + COMPRESSED_END >= 0 ? view.getUint32(at + COMPRESSED_END, true) : 0;
  }
  return 0;
}
