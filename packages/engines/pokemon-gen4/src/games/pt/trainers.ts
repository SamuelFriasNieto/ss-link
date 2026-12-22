// Los entrenadores corrientes de Platino: los que están por los mapas y te retan al verte (ADR 0033). Es dato del juego,
// sacado de los personajes de los mapas de github.com/pret/pokeplatinum.
//
// Quedan fuera a propósito:
// - Los líderes y los demás combates de la historia: el juego no los marca (ver `bosses.ts`).
// - Las tres del gimnasio de Gardenia (259, 260 y 324): combaten con guion propio, y el juego solo las marca con ella.
// - 266, 330 y 348: el juego los marca al ganar a su líder, pero en Platino no están en ningún gimnasio al que se llegue.
// - Los que se pueden repetir cada día, como los del restaurante: el juego quita su marca.

/** Tramos de números seguidos: [primero, último]. */
// prettier-ignore
export const RANGES: readonly [number, number][] = [
  [1, 4], [10, 49], [53, 53], [55, 57], [65, 76], [78, 85], [88, 96], [99, 99], [102, 108], [110, 111], [113, 114],
  [119, 121], [127, 130], [132, 148], [153, 154], [159, 164], [166, 168], [170, 175], [180, 180], [183, 196],
  [201, 206], [224, 237], [240, 240], [244, 245], [256, 258], [265, 265], [268, 290], [292, 294], [298, 314],
  [322, 323], [325, 329], [331, 333], [335, 335], [337, 341], [343, 344], [346, 346], [355, 362], [366, 367],
  [372, 373], [377, 383], [386, 386], [388, 390], [392, 401], [410, 410], [412, 412], [417, 423], [425, 428],
  [430, 430], [442, 447], [450, 459], [482, 483], [486, 486], [488, 492], [494, 494], [496, 500], [503, 510],
  [512, 520], [522, 526], [529, 534], [553, 604], [606, 606], [827, 832], [844, 846],
];
