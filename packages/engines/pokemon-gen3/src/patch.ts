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

/** Lo que se cambia un rato lleva detrás lo que había, en un trozo de la ROM: una sesión que se corta no lo devuelve, y la siguiente sí. */
const LOAN = { size: 16, bytes: 8, data: 8 };
const NONE = 0xffff_ffff;
const words = (...values: number[]) => new Uint8Array(Uint32Array.from(values).buffer);

/** Cambios del programa que se devuelven: los de un combate en pareja. De ocho bytes como mucho cada uno. */
export class Loans {
  constructor(
    private readonly game: Game,
    private readonly at: number,
  ) {}

  /** Lo que había en cada sitio cambiado. */
  private get kept(): MemoryPiece[] {
    const count = view(this.game, this.at, 4)?.u32(this.at) ?? NONE;
    if (count === NONE) return [];
    const raw = view(this.game, this.at + 4, count * LOAN.size)?.raw;
    if (!raw) return [];
    const dv = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
    return Array.from({ length: count }, (_, i) => {
      const at = i * LOAN.size;
      return { address: dv.getUint32(at, true), bytes: raw.slice(at + LOAN.data, at + LOAN.data + dv.getUint32(at + 4, true)) };
    });
  }

  /** Cambia esos sitios. Se puede llamar más de una vez: lo que hay que devolver es siempre lo primero. */
  put(pieces: readonly MemoryPiece[]): boolean {
    const kept = this.kept;
    for (const { address, bytes } of pieces) {
      if (bytes.length > LOAN.bytes) throw new Error('Un cambio que se devuelve es de ocho bytes como mucho');
      if (kept.some((k) => k.address === address)) continue;
      const now = view(this.game, address, bytes.length)?.raw;
      if (!now) return false;
      kept.push({ address, bytes: now.slice() });
    }
    const record = new Uint8Array(4 + kept.length * LOAN.size);
    record.set(words(kept.length));
    kept.forEach(({ address, bytes }, i) => {
      record.set(words(address, bytes.length), 4 + i * LOAN.size);
      record.set(bytes, 4 + i * LOAN.size + LOAN.data);
    });
    return this.game.memory.writeCode(this.game.region, [{ address: this.at, bytes: record }, ...pieces]);
  }

  /** Lo devuelve todo. */
  back(): void {
    const kept = this.kept;
    if (kept.length) this.game.memory.writeCode(this.game.region, [...kept, { address: this.at, bytes: words(NONE) }]);
  }
}
