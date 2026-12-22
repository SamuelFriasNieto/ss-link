// Lo que da cada especie al debilitarla, leído de la ROM del jugador: en el mismo archivo en todas las versiones.
import { ROM_PATHS } from '../tables';
import type { RomReader } from '@ss-link/core';
import { MAX_SPECIES } from '@ss-link/family-pokemon';
import { openNarc, romFiles } from '@ss-link/system-nds';
import { parseYield, type Yield } from './gains';

const PERSONAL = ROM_PATHS.personal;

/** Null si la ROM no lo tiene donde debe, o si le falta alguna especie. */
export async function loadYields(rom: RomReader): Promise<ReadonlyMap<number, Yield> | null> {
  const file = (await romFiles(rom)).open(PERSONAL);
  const archive = file && (await openNarc(file));
  if (!archive) return null;
  const yields = new Map<number, Yield>();
  for (let species = 1; species <= MAX_SPECIES; species++) {
    const personal = await archive.file(species);
    const gives = personal && parseYield(personal);
    if (!gives) return null;
    yields.set(species, gives);
  }
  return yields;
}
