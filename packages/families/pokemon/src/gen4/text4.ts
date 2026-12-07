import table from '../../data/text4-int.json';

/** Tabla internacional de caracteres de Gen 4 (portada de PKHeX, GPLv3). Índice = valor del juego. */
const TABLE = table as (string | null)[];
const TERMINATOR = 0xffff;
const INVALID = 0x01ac; // '?'

const REVERSE = new Map<string, number>();
TABLE.forEach((ch, i) => {
  if (ch !== null && !REVERSE.has(ch)) REVERSE.set(ch, i);
});

export function decodeText4(units: Uint16Array): string {
  let s = '';
  for (const u of units) {
    if (u === TERMINATOR || u === 0) break;
    s += TABLE[u] ?? '?';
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
