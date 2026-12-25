import type { RomInfo } from '@ss-link/core';

/** Las generaciones de juegos que se saben leer. Las dos numeran igual especies, movimientos, habilidades y objetos. */
export type Generation = 4 | 5;

/** Los tres primeros caracteres del código de Blanco, Negro, Blanco 2 y Negro 2; el cuarto es el idioma. */
const GEN5_CODES: readonly string[] = ['IRA', 'IRB', 'IRD', 'IRE'];

/** La generación de una ROM de DS, por su código. De las que no se conocen, la 4.ª: es la que se ha buscado siempre. */
export const generationOf = (rom: RomInfo): Generation => (GEN5_CODES.includes(rom.header.gameCode.slice(0, 3)) ? 5 : 4);
