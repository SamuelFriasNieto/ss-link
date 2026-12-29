import type { RomInfo } from '@ss-link/core';

/** Las generaciones con tablas de datos en la app. Numeran igual especies, movimientos, habilidades y objetos. */
export type Generation = 4 | 5 | 6;

/** Los tres primeros caracteres del código de Blanco, Negro, Blanco 2 y Negro 2; el cuarto es el idioma. */
const GEN5_CODES: readonly string[] = ['IRA', 'IRB', 'IRD', 'IRE'];

// El sistema 3DS entrega los cuatro caracteres que siguen a CTR-P-.
export function generationOf(rom: RomInfo): Generation {
  const { gameCode } = rom.header;
  if (rom.systemId === '3ds' && (gameCode === 'EKJA' || gameCode === 'EK2A')) return 6;
  return GEN5_CODES.includes(gameCode.slice(0, 3)) ? 5 : 4;
}
