// Cambiar el programa del juego: un bloque nuestro en el hueco del final de la ROM, que ninguna versión usa, y los sitios del juego
// que saltan a él. Solo se escribe en la ROM que hay en memoria; el archivo no se toca.
import type { MemoryPiece } from '@ss-link/core';
import { fingerprint } from './overworld/code';
import { type Game, view } from './readers';
import type { GameFunction } from './versions';

/** De lo que está relleno el hueco. */
const FILLER = 0xff;
/** Lo que ocupa cada función y su huella. */
export type Prints = Partial<Record<GameFunction, readonly [size: number, hash: number]>>;

export const sameBytes = (a: Uint8Array, b: Uint8Array): boolean => a.length === b.length && a.every((v, i) => v === b[i]);

/** Si esas funciones son las que conocemos. Null si aún no hay memoria. */
export function knows(game: Game, prints: Prints): boolean | null {
  for (const [name, [size, hash]] of Object.entries(prints)) {
    const code = view(game, game.version.functions[name as GameFunction], size);
    if (!code) return null;
    if (fingerprint(code.raw) !== hash) return false;
  }
  return true;
}

/**
 * Pone el bloque y los saltos, si no están ya: otra sesión con el juego abierto los ha podido dejar. False, sin tocar nada, si el
 * programa no es el que conocemos o el sitio está ocupado; null si aún no hay memoria.
 */
export function install(game: Game, prints: Prints, block: MemoryPiece, hooks: readonly MemoryPiece[]): boolean | null {
  const now = (piece: MemoryPiece) => view(game, piece.address, piece.bytes.length)?.raw ?? null;
  const there = now(block);
  if (!there) return null;
  if ([block, ...hooks].every((p) => sameBytes(now(p)!, p.bytes))) return true;
  if (!there.every((b) => b === FILLER) || !knows(game, prints)) return false;
  return game.memory.writeCode(game.region, [block, ...hooks]) || null;
}
