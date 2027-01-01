// El texto de golpe (ADR 0068). La letra a letra, igual en todos los de esta generación, son dos funciones: una cuenta la espera
// antes de pintar y la otra repite, en el mismo fotograma, tantas letras como diga el texto. Aquí se les dice que no haya espera
// y que sean 255. Son dos órdenes suyas, cada una en su sitio: no hace falta memoria libre. La segunda se para sola cuando el
// texto pide el botón o una pausa, así que eso sigue igual.
// Se mira en cada fotograma cómo está el juego: un estado guardado o un reinicio lo cambian.
import { type MemoryPiece, type Unavailable, unavailable } from '@ss-link/core';
import type { InstantText } from '@ss-link/family-pokemon';
import { ArmFinder, fingerprint } from '@ss-link/system-3ds';
import { bytes, type Game, readProgram } from './readers';

/** Si el emulador no puede cambiar el código, cuántas llamadas se espera para volver a intentarlo: cada vez es una pausa. */
const RETRY_AFTER = 60;
/** Cada orden, con las que tiene alrededor: la que se cambia va la segunda, y libre, porque un estado guardado puede traer la nuestra. */
const CHANGES = [
  // ¿Ha pasado ya la espera? En X, `0x38E75C`, `ldrb r0, [r4, #0x23]` pasa a `mov r0, #0`.
  { print: fingerprint('e5d41024 ........ e2811001 e20110ff e1510000 e5c41024 9a......'), game: 0xe5d40023, instant: 0xe3a00000 },
  // ¿Cuántas letras tocan? En X, `0x38F080`, `ldrb r1, [r4, #0x2a]` pasa a `mov r1, #255`.
  { print: fingerprint('1a...... ........ e2855001 e1550001 ba...... e5d41094'), game: 0xe5d4102a, instant: 0xe3a010ff },
];
const WORD = 4;

interface Change {
  address: number;
  game: number;
  instant: number;
}

/** `end`: dónde acaba el programa; undefined mientras se lee la ROM y null si no cuadra. */
export function instantText(game: Game, end: () => number | null | undefined): InstantText {
  /** Undefined hasta que se buscan; null si no están: en esa versión no se toca nada. */
  let changes: Change[] | null | undefined;
  let retryIn = 0;
  const word = (address: number) => {
    const now = bytes(game, address, WORD);
    return now && new DataView(now.buffer, now.byteOffset, WORD).getUint32(0, true);
  };

  const find = (): Change[] | null | undefined => {
    const to = end();
    if (typeof to !== 'number') return to;
    if (!word(game.version.program.start)) return undefined; // la consola aún no lo ha cargado
    const code = readProgram(game, to);
    if (!code) return undefined;
    const finder = new ArmFinder(code);
    const found = CHANGES.flatMap(({ print, ...change }) => {
      const at = finder.only(print);
      return at === null ? [] : [{ address: at + WORD, ...change }];
    });
    return found.length === CHANGES.length ? found : null;
  };

  return {
    apply(on): true | Unavailable {
      if (changes === undefined) changes = find();
      if (changes === undefined) return true;
      if (changes === null) return unavailable(game.texts.noInstantText);
      const pieces: MemoryPiece[] = [];
      for (const { address, game: theirs, instant } of changes) {
        const now = word(address);
        if (now !== theirs && now !== instant) return true; // reiniciándose: el código aún no está
        const wanted = on ? instant : theirs;
        if (now !== wanted) pieces.push({ address, bytes: new Uint8Array(Uint32Array.of(wanted).buffer) });
      }
      if (pieces.length === 0) return true;
      if (retryIn > 0) retryIn--;
      else retryIn = game.memory.writeCode(game.region, pieces) ? 0 : RETRY_AFTER;
      return true;
    },
  };
}
