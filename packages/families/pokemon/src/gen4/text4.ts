import table from '../../data/text4-int.json';

/** Tabla internacional de caracteres de Gen 4 (portada de PKHeX, GPLv3). Índice = valor del juego. */
const TABLE = table as (string | null)[];
const TERMINATOR = 0xffff;
const INVALID = 0x01ac; // '?'

const REVERSE = new Map<string, number>();
TABLE.forEach((ch, i) => {
  if (ch !== null && !REVERSE.has(ch)) REVERSE.set(ch, i);
});

/** Los saltos de línea de los textos largos. */
const LINE_BREAK = 0xe000;

/** Los nombres de los entrenadores van comprimidos: esta marca y, detrás, letras de 9 bits en palabras de 15. */
const PACKED = 0xf100;
const PACKED_END = 0x1ff;

function unpack(units: Uint16Array): number[] {
  const out: number[] = [];
  let [bits, have] = [0, 0];
  for (const u of units) {
    bits |= (u & 0x7fff) << have;
    have += 15;
    for (; have >= 9; have -= 9, bits >>>= 9) {
      if ((bits & 0x1ff) === PACKED_END) return out;
      out.push(bits & 0x1ff);
    }
  }
  return out;
}

/** `lineBreak`: qué se pone en cada salto de línea; sin él, como lo que no es un carácter. */
export function decodeText4(units: Uint16Array, lineBreak = '?'): string {
  if (units[0] === PACKED) return decodeText4(Uint16Array.from(unpack(units.subarray(1))), lineBreak);
  let s = '';
  for (const u of units) {
    if (u === TERMINATOR || u === 0) break;
    s += u === LINE_BREAK ? lineBreak : (TABLE[u] ?? '?');
  }
  return s;
}

export function encodeText4(s: string): Uint16Array {
  const chars = Array.from(s);
  const out = new Uint16Array(chars.length + 1);
  chars.forEach((c, i) => (out[i] = REVERSE.get(c) ?? INVALID));
  out[chars.length] = TERMINATOR;
  return out;
}
