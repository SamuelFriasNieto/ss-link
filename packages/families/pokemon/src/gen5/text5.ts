import { withoutHidden } from '@ss-link/core';

/** Los textos de la 5.ª generación van en UTF-16, terminados en 0xFFFF. */
const TERMINATOR = 0xffff;
/** Los símbolos de sexo que usa el juego, que no son los de Unicode. */
const FROM_GAME = new Map([
  [0x246d, '♂'],
  [0x246e, '♀'],
]);
const TO_GAME = new Map([...FROM_GAME].map(([unit, ch]) => [ch, unit]));
/** Medio carácter de los de dos palabras (que el juego no usa) o uno propio de su letra, que no está en ninguna otra. */
const NOT_TEXT = /[\ud800-\uf8ff]/;

/** Lo que no se puede enseñar sale como «?»: con un carácter oculto, los demás jugadores descartarían el Pokémon. */
export function decodeText5(units: Uint16Array): string {
  let s = '';
  for (const u of units) {
    if (u === TERMINATOR || u === 0) break;
    const ch = FROM_GAME.get(u) ?? String.fromCharCode(u);
    s += NOT_TEXT.test(ch) || withoutHidden(ch) !== ch ? '?' : ch;
  }
  return s;
}

export function encodeText5(s: string): Uint16Array {
  return Uint16Array.from([...Array.from({ length: s.length }, (_, i) => TO_GAME.get(s[i]) ?? s.charCodeAt(i)), TERMINATOR]);
}
