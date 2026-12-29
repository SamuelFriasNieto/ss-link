// Lo que el propio programa de un juego de 3DS deja sin usar, según la cabecera de su ROM (ExHeader).
import type { RomReader } from '@ss-link/core';
import { openGame, view } from './cartridge';

/** De la cabecera: dónde empieza cada parte del programa, cuántas páginas ocupa y cuánto mide. Los ceros van tras los datos. */
const PROGRAM = { code: 0x210, data: 0x230, zeros: 0x23c } as const;
const PAGE = 0x1000;

export interface Tail {
  from: number;
  to: number;
}

/**
 * Lo que sobra de la última página del código y de la última de los datos. La consola reparte la memoria por páginas, así
 * que está en uso, y el programa acaba antes: nadie más la toca. Son unos cientos de bytes; para más, `OwnMemory`.
 * Null si no es una ROM de 3DS o lo que dice no cuadra.
 */
export async function programTails(rom: RomReader): Promise<{ code: Tail; data: Tail } | null> {
  const game = await openGame(rom);
  if (!game) return null;
  const u32 = (at: number) => view(game.header).getUint32(at, true);
  const part = (at: number) => ({ from: u32(at), pages: u32(at + 4), size: u32(at + 8) });
  const [code, data] = [part(PROGRAM.code), part(PROGRAM.data)];
  if ([code, data].some(({ from, pages, size }) => !from || from % PAGE || !size || size > pages * PAGE)) return null;
  const tail = (end: number): Tail => ({ from: Math.ceil(end / 4) * 4, to: Math.ceil(end / PAGE) * PAGE });
  return { code: tail(code.from + code.size), data: tail(data.from + data.size + u32(PROGRAM.zeros)) };
}
