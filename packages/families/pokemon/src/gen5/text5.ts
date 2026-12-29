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

/** Con lo que empieza un texto comprimido, como los nombres de los entrenadores: letras de 9 bits seguidas, y 0x1FF al acabar. */
const PACKED = 0xf100;
const PACKED_BITS = 9;
const PACKED_END = 0x1ff;

function unpack(units: Uint16Array): Uint16Array {
  const text: number[] = [];
  let bits = 0;
  let held = 0;
  for (const u of units.subarray(1)) {
    bits |= u << held;
    held += 16;
    for (; held >= PACKED_BITS; held -= PACKED_BITS, bits >>>= PACKED_BITS) {
      const letter = bits & PACKED_END;
      if (letter === PACKED_END) return Uint16Array.from(text);
      text.push(letter);
    }
  }
  return Uint16Array.from(text);
}

/** Lo que no se puede enseñar sale como «?»: con un carácter oculto, los demás jugadores descartarían el Pokémon. */
export const visible = (ch: string) => (NOT_TEXT.test(ch) || withoutHidden(ch) !== ch ? '?' : ch);

export function decodeText5(units: Uint16Array): string {
  let s = '';
  for (const u of units[0] === PACKED ? unpack(units) : units) {
    if (u === TERMINATOR || u === 0) break;
    s += visible(FROM_GAME.get(u) ?? String.fromCharCode(u));
  }
  return s;
}

export function encodeText5(s: string): Uint16Array {
  return Uint16Array.from([...Array.from({ length: s.length }, (_, i) => TO_GAME.get(s[i]) ?? s.charCodeAt(i)), TERMINATOR]);
}
