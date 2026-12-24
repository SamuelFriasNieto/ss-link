// Los PP base de cada movimiento, de los datos de movimientos de la ROM (`archives.moves` de su programa, un `MoveTbl` de pret por movimiento):
// hacen falta para saber si los PP de un Pokémon están al máximo (ADR 0063).
import type { RomReader } from '@ss-link/core';
import { openNarc, romFiles } from '@ss-link/system-nds';

const PP = 6;

/** Por número de movimiento; null si la ROM no tiene los datos donde debe. */
export async function loadBasePp(rom: RomReader, moves: string): Promise<ReadonlyMap<number, number> | null> {
  const file = (await romFiles(rom)).open(moves);
  const archive = file && (await openNarc(file));
  if (!archive) return null;
  const pp = new Map<number, number>();
  for (let move = 1; move < archive.count; move++) {
    const data = await archive.file(move);
    if (data && data.length > PP) pp.set(move, data[PP]!);
  }
  return pp;
}
