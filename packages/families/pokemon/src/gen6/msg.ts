// Los archivos de textos de la 6.ª generación: los de la 5.ª, pero cada texto acaba en un cero.
import { readMessages } from '../gen5/msg';
import { visible } from '../gen5/text5';

const TERMINATOR = 0;
/** Una orden para el juego (un color, el nombre de alguien…): detrás va cuántas palabras ocupa. */
const ORDER = 0x10;

function decodeText6(units: Uint16Array): string {
  let s = '';
  for (let i = 0; i < units.length && units[i] !== TERMINATOR; i++) {
    if (units[i] === ORDER) i += 1 + (units[i + 1] ?? 0);
    else if (units[i] === 10) s += ' ';
    else s += visible(String.fromCharCode(units[i]));
  }
  return s;
}

/** Los símbolos que la consola tiene en una zona propia y que se pueden poner en un nombre. */
const SYMBOLS: Partial<Record<number, string>> = { 0xe08e: '♂', 0xe08f: '♀' };

/** Un nombre puesto por el jugador, que acaba en un cero si no ocupa todo su sitio. */
export function decodeName6(units: Uint16Array): string {
  const end = units.indexOf(TERMINATOR);
  return Array.from(end < 0 ? units : units.subarray(0, end), (u) => SYMBOLS[u] ?? visible(String.fromCharCode(u))).join('');
}

/** Los textos de un archivo; null si no lo es o no cuadra. */
export const decodeMessages6 = (bytes: Uint8Array): string[] | null => readMessages(bytes, TERMINATOR)?.map(decodeText6) ?? null;
