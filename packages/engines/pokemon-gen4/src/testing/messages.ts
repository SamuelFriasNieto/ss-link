import { encodeText4 } from '@ss-link/family-pokemon';

/** El salto de línea de los textos del juego. */
const LINE_BREAK = 0xe000;
/** Cada línea acaba con la marca de fin, que se cambia por el salto en todas menos la última. */
const encode = (text: string) =>
  text.split('\n').flatMap((line, i, all) => [...encodeText4(line)].map((c) => (c === 0xffff && i < all.length - 1 ? LINE_BREAK : c)));

/** Un archivo de mensajes de la 4.ª generación con esos textos, cifrado como lo hace el juego. */
export function encodeMessages(texts: string[], seed: number): Uint8Array {
  const units = texts.map((t) => encode(t));
  const tableEnd = 4 + texts.length * 8;
  const size = tableEnd + units.reduce((n, u) => n + u.length * 2, 0);
  const buf = new Uint8Array(size);
  const dv = new DataView(buf.buffer);
  dv.setUint16(0, texts.length, true);
  dv.setUint16(2, seed, true);
  let at = tableEnd;
  units.forEach((u, i) => {
    const key = Math.imul(Math.imul(seed, 0x2fd) & 0xffff, i + 1) & 0xffff;
    const k2 = (key | (key << 16)) >>> 0;
    dv.setUint32(4 + i * 8, (at ^ k2) >>> 0, true);
    dv.setUint32(8 + i * 8, (u.length ^ k2) >>> 0, true);
    let ck = Math.imul(0x91bd3, i + 1) & 0xffff;
    u.forEach((c, j) => {
      dv.setUint16(at + j * 2, c ^ ck, true);
      ck = (ck + 0x493d) & 0xffff;
    });
    at += u.length * 2;
  });
  return buf;
}
