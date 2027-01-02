import type { RomInfo } from '@ss-link/core';

/** Las generaciones con tablas de datos en la app. Numeran igual especies, movimientos y habilidades; los objetos de la 3.ª y la 6.ª, no. */
export type Generation = 3 | 4 | 5 | 6;
/** La que lleva puesta un Pokémon: sin ninguna, es de la 4.ª. */
export type MarkedGeneration = Exclude<Generation, 4>;

/** X, Y, Rubí Omega y Zafiro Alfa, de los que solo se conoce el cartucho de Europa. */
const GEN6_CODES: readonly string[] = ['EKJA', 'EK2A', 'ECRA', 'ECLA'];
/** Los tres primeros caracteres del código de Blanco, Negro, Blanco 2 y Negro 2; el cuarto es el idioma. */
const GEN5_CODES: readonly string[] = ['IRA', 'IRB', 'IRD', 'IRE'];

// El sistema 3DS entrega los cuatro caracteres que siguen a CTR-P-.
export function generationOf(rom: RomInfo): Generation {
  const { gameCode } = rom.header;
  if (rom.systemId === 'gba') return 3; // todos los de Game Boy Advance
  if (rom.systemId === '3ds' && GEN6_CODES.includes(gameCode)) return 6;
  return GEN5_CODES.includes(gameCode.slice(0, 3)) ? 5 : 4;
}
