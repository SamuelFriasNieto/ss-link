// De quién sale cada especie, de la ROM, para los Pokémon de más de los jefes (ADR 0047).
import type { RomReader } from '@ss-link/core';
import { MAX_SPECIES, previousOf } from '@ss-link/family-pokemon';
import { openNarc, romFiles } from '@ss-link/system-nds';

// EvoMethod, igual en HG/SS y en Platino. Solo estos métodos guardan un nivel en el segundo campo.
const BY_LEVEL = new Set([4, 8, 9, 10, 11, 12, 13, 14, 22, 23]);

export async function loadPrevious(rom: RomReader, path: string) {
  const file = (await romFiles(rom)).open(path);
  const archive = file && (await openNarc(file));
  return archive ? previousOf((species) => archive.file(species), MAX_SPECIES, BY_LEVEL) : null;
}
