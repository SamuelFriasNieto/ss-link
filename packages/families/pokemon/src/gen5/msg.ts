// Los archivos de textos de la 5.ª generación (nombres de movimientos, de objetos, de sitios…). Una cabecera (secciones,
// textos por sección y dónde empieza cada una) y, en la sección, una tabla con el sitio y la longitud de cada texto. Los
// textos van cifrados, con una clave que sale de su número y gira tres bits en cada carácter.
import { decodeText5 } from './text5';

const HEADER = 12;
const ENTRY = 8;
const TERMINATOR = 0xffff;

/**
 * Las letras de cada texto de la primera sección, en su orden (las listas solo tienen esa); null si no es un archivo de textos
 * o no cuadra. `end`: con lo que acaba cada uno, que es lo que cambia en la 6.ª generación.
 */
export function readMessages(bytes: Uint8Array, end: number): Uint16Array[] | null {
  if (bytes.length < HEADER + 4) return null;
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const count = dv.getUint16(2, true);
  const section = dv.getUint32(HEADER, true);
  if (dv.getUint16(0, true) === 0 || section + 4 + count * ENTRY > bytes.length) return null;
  const texts: Uint16Array[] = [];
  for (let i = 0; i < count; i++) {
    const entry = section + 4 + i * ENTRY;
    const at = section + dv.getUint32(entry, true);
    const length = dv.getUint16(entry + 4, true);
    if (length === 0 || at + length * 2 > bytes.length) return null;
    const units = new Uint16Array(length);
    let key = (0x7c89 + i * 0x2983) & 0xffff;
    for (let j = 0; j < length; j++) {
      units[j] = dv.getUint16(at + j * 2, true) ^ key;
      key = ((key << 3) | (key >>> 13)) & 0xffff;
    }
    // Cada texto acaba en su marca: si no sale, la clave no es esta y lo demás sería basura.
    if (units[length - 1] !== end) return null;
    texts.push(units);
  }
  return texts;
}

/** Los textos de un archivo; null si no lo es o no cuadra. No rellena huecos. */
export const decodeMessages5 = (bytes: Uint8Array): string[] | null => readMessages(bytes, TERMINATOR)?.map(decodeText5) ?? null;
