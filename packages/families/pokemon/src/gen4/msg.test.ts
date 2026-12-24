import { describe, expect, test } from 'vitest';
import { decodeMessages } from './msg';
import { decodeText4, encodeText4 } from './text4';

/** Un archivo de mensajes de la 4.ª generación con esos textos, cifrado como lo hace el juego. */
function encodeMessages(texts: string[], seed: number): Uint8Array {
  const units = texts.map((t) => [...encodeText4(t), 0xffff]);
  const tableEnd = 4 + texts.length * 8;
  const size = tableEnd + units.reduce((n, u) => n + u.length * 2, 0);
  const buf = new Uint8Array(size);
  const dv = new DataView(buf.buffer);
  dv.setUint16(0, texts.length, true);
  dv.setUint16(2, seed, true);
  let at = tableEnd;
  units.forEach((u, i) => {
    const key = (Math.imul(Math.imul(seed, 0x2fd) & 0xffff, i + 1)) & 0xffff;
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

describe('textos de la 4.ª generación', () => {
  test('descifra cada texto, en su orden', () => {
    expect(decodeMessages(encodeMessages(['-', 'Destructor', 'Síntesis', 'Picotazo Ven'], 0x1234))).toEqual(['-', 'Destructor', 'Síntesis', 'Picotazo Ven']);
  });

  test('con otra semilla, igual', () => {
    expect(decodeMessages(encodeMessages(['Placaje', 'Gruñido'], 0xbeef))).toEqual(['Placaje', 'Gruñido']);
  });

  test('el salto de línea es lo que se pida; sin pedirlo, como lo que no es un carácter', () => {
    const units = Uint16Array.from([...encodeText4('Sí').slice(0, 2), 0xe000, ...encodeText4('no?')]);
    expect(decodeText4(units, '\n')).toBe('Sí\nno?');
    expect(decodeText4(units)).toBe('Sí?no?');
  });

  test('un archivo sin textos es una lista vacía', () => {
    expect(decodeMessages(encodeMessages([], 7))).toEqual([]);
  });

  test('lo que no cuadra no es un archivo de mensajes', () => {
    expect(decodeMessages(new Uint8Array(2))).toBeNull();
    const cut = encodeMessages(['Placaje', 'Gruñido'], 9);
    expect(decodeMessages(cut.subarray(0, cut.length - 4))).toBeNull(); // el último texto se sale
    expect(decodeMessages(cut.subarray(0, 12))).toBeNull(); // la tabla no cabe
  });
});
