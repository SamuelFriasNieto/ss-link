// El texto de golpe (ADR 0068). En estos juegos, la tarea que pinta un texto (`printsys.c`) ya sabe pintar varias letras
// por fotograma: repite tantas veces como diga el texto, y se para sola cuando este pide el botón, una pausa o un sonido.
// Aquí se le dice que sean 255 y que ninguna deje espera. Son tres órdenes suyas, cada una en su sitio: no hace falta
// memoria libre. Las pausas que pide el propio texto van por otro camino y siguen igual.
// Se mira en cada fotograma cómo está el juego: un estado guardado o un reinicio lo cambian.
import { type Memory, type MemoryPiece, MemoryView, type Unavailable, unavailable } from '@ss-link/core';
import type { InstantText } from '@ss-link/family-pokemon';
import { CodeFinder, fingerprint, type Overlay } from '@ss-link/system-nds';
import type { Texts } from './texts';

/** Si el emulador no puede cambiar el código, cuántas llamadas se espera para volver a intentarlo: cada vez es una pausa. */
const RETRY_AFTER = 60;
/** Donde la tarea lee cuántas letras tocan: las del texto acelerado con un botón y las de siempre. */
const COUNT = fingerprint('0708 0fc0 d001 7f6c e000 7eec');
/** Donde, pintada una letra, apunta cuánto falta para la siguiente. */
const WAIT = fingerprint('0700 0fc0 d001 7f28 e000 7ea8 77a8 68a8 .... .... 6a69 2900');
/** Lo más que hay de un trozo al otro: son de la misma función. En Negro japonés están más cerca (`0x8a`) que en los demás (`0xc6`). */
const APART = 0x100;
const ALL_LETTERS = 0x24ff; // movs r4, #255
const NOTHING = 0x46c0; // nop

interface Change {
  address: number;
  game: number;
  instant: number;
}

/** Las órdenes que se cambian, o null si la tarea no aparece justo una vez: en esa versión no se toca nada. */
export function findText({ base, code }: Overlay): Change[] | null {
  const finder = new CodeFinder(new MemoryView({ name: 'arm9', base, size: code.length }, code));
  const [count, wait] = [finder.only(COUNT), finder.only(WAIT)];
  if (count === null || wait === null || wait < count || wait > count + APART) return null;
  return [
    { address: count + 6, game: COUNT[3]!, instant: ALL_LETTERS },
    { address: count + 10, game: COUNT[5]!, instant: ALL_LETTERS },
    { address: wait + 12, game: WAIT[6]!, instant: NOTHING },
  ];
}

export interface InstantTextDeps {
  memory: Memory;
  region: string;
  texts: Texts;
  /** El código principal de esta ROM, o null si no se puede leer. */
  code(): Promise<Overlay | null>;
}

export class GameInstantText implements InstantText {
  private changes: Change[] | 'reading' | null = 'reading';
  private retryIn = 0;

  constructor(private readonly deps: InstantTextDeps) {
    deps.code().then(
      (code) => (this.changes = code && findText(code)),
      () => (this.changes = null),
    );
  }

  apply(on: boolean): true | Unavailable {
    const { changes } = this;
    if (changes === 'reading') return true; // es leer un archivo: aún no hay ni textos
    if (!changes) return unavailable(this.deps.texts.noInstantText);
    const { memory, region } = this.deps;
    const pieces: MemoryPiece[] = [];
    for (const { address, game, instant } of changes) {
      const now = memory.read(region, { address, length: 2 })?.u16(address);
      if (now !== game && now !== instant) return true; // el juego todavía no ha cargado su código
      const wanted = on ? instant : game;
      if (now !== wanted) pieces.push({ address, bytes: Uint8Array.of(wanted & 0xff, wanted >> 8) });
    }
    if (pieces.length === 0) return true;
    if (this.retryIn > 0) this.retryIn--;
    else this.retryIn = memory.writeCode(region, pieces) ? 0 : RETRY_AFTER;
    return true;
  }
}
