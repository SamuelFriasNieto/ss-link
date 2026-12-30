// Las especies de Hoenn llevan dentro de los juegos de la 3.ª generación otro número que en la Pokédex nacional, que es el
// que usa el resto de la app.

/** La última especie de la 3.ª generación (Deoxys). */
export const MAX_SPECIES_GEN3 = 386;

/** El primero del juego que no coincide: del 252 al 276 no hay ninguno. */
const FIRST = 277;
/** El número nacional de cada especie del juego, desde la 277 (de PKHeX). */
const NATIONAL = [
  252, 253, 254, 255, 256, 257, 258, 259, 260, 261, 262, 263, 264, 265, 266, 267, 268, 269, 270, 271, 272, 273, 274, 275, 290, 291, 292, 276, 277, 285, 286,
  327, 278, 279, 283, 284, 320, 321, 300, 301, 352, 343, 344, 299, 324, 302, 339, 340, 370, 341, 342, 349, 350, 318, 319, 328, 329, 330, 296, 297, 309, 310,
  322, 323, 363, 364, 365, 331, 332, 361, 362, 337, 338, 298, 325, 326, 311, 312, 303, 307, 308, 333, 334, 360, 355, 356, 315, 287, 288, 289, 316, 317, 357,
  293, 294, 295, 366, 367, 368, 359, 353, 354, 336, 335, 369, 304, 305, 306, 351, 313, 314, 345, 346, 347, 348, 280, 281, 282, 371, 372, 373, 374, 375, 376,
  377, 378, 379, 382, 383, 384, 380, 381, 385, 386, 358,
];
const INTERNAL = new Map(NATIONAL.map((national, i) => [national, FIRST + i]));

/** El número nacional de una especie del juego, o null si no la hay. */
export const nationalSpecies3 = (internal: number): number | null => (internal >= 1 && internal < 252 ? internal : (NATIONAL[internal - FIRST] ?? null));

/** El número que le da el juego a una especie nacional, o null si no existe en la 3.ª generación. */
export const internalSpecies3 = (national: number): number | null => (national >= 1 && national < 252 ? national : (INTERNAL.get(national) ?? null));
