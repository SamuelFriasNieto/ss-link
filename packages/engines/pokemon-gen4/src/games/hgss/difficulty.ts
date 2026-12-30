// De quién salen los Pokémon de más de cada jefe de HeartGold y SoulSilver (ADR 0047). Números de entrenador de pret
// (trainers.h), independientes de las marcas de historia.

/** Con estar en la tabla basta para usar el ajuste de jefes, incluso en las revanchas sin fuente. */
export const BOSSES_ALONE = [485, 244, 701, 260, 261, 727, 733, 734, 735, 736, 737];

/** Cada jefe y su revancha: líderes en el orden de las revanchas del Dojo, luego Alto Mando y ejecutivos Rocket. */
export const REMATCHES: readonly (readonly [number, number])[] = [
  [20, 712],
  [21, 713],
  [30, 714],
  [31, 715],
  [32, 716],
  [33, 717],
  [34, 718],
  [35, 719],
  [253, 720],
  [254, 721],
  [255, 722],
  [256, 723],
  [257, 724],
  [258, 725],
  [259, 726],
  [245, 702],
  [247, 703],
  [418, 704],
  [246, 705],
  [486, 706],
  [488, 487],
  [479, 478],
];

/** Rival según su inicial (Cyndaquil, Totodile o Chikorita): cada combate, de los siguientes. */
export const LINES = [
  [2, 266, 267, 289, 268, 286, 490],
  [3, 269, 270, 271, 272, 287, 491],
  [265, 1, 263, 288, 264, 285, 489],
];

/** Las chicas kimono: cada una, de las demás. */
export const CIRCLES = [[162, 160, 164, 161, 163]];
