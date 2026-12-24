// Los archivos de mensajes de la 4.ª generación (los textos del juego: nombres de movimientos, de objetos…). Cada uno
// lleva una cabecera (número de textos y semilla), una tabla cifrada con la posición y la longitud de cada texto, y los
// textos, cifrados carácter a carácter. Es de Pokémon, no de la DS: el paquete en que viajan lo lee system-nds.
import { decodeText4 } from './text4';

const HEADER = 4;
const ENTRY = 8;

/** Los textos del archivo, en su orden; null si no lo es o no cuadra. `lineBreak`: como en `decodeText4`. */
export function decodeMessages(bytes: Uint8Array, lineBreak?: string): string[] | null {
  if (bytes.length < HEADER) return null;
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const count = dv.getUint16(0, true);
  const seed = dv.getUint16(2, true);
  if (HEADER + count * ENTRY > bytes.length) return null;
  const texts: string[] = [];
  for (let i = 0; i < count; i++) {
    const key = Math.imul(Math.imul(seed, 0x2fd) & 0xffff, i + 1) & 0xffff;
    const both = (key | (key << 16)) >>> 0;
    const at = (dv.getUint32(HEADER + i * ENTRY, true) ^ both) >>> 0;
    const length = (dv.getUint32(HEADER + i * ENTRY + 4, true) ^ both) >>> 0;
    if (at + length * 2 > bytes.length) return null;
    const units = new Uint16Array(length);
    let charKey = Math.imul(0x91bd3, i + 1) & 0xffff;
    for (let j = 0; j < length; j++) {
      units[j] = dv.getUint16(at + j * 2, true) ^ charKey;
      charKey = (charKey + 0x493d) & 0xffff;
    }
    texts.push(decodeText4(units, lineBreak));
  }
  return texts;
}
