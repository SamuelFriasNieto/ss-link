// Los entrenadores corrientes de HeartGold/SoulSilver: los que están por los mapas y te retan al verte (ADR 0033). Es dato
// del juego, sacado de github.com/pret/pokeheartgold: los personajes de los mapas con `std_trainer`, más los que tienen guion
// propio pero el juego marca igual (las cuatro disfrazadas del gimnasio de Ciudad Fucsia, una Bella del Centro Pokémon de
// Ciudad Olivo y una recluta de la Torre Radio).
//
// Quedan fuera a propósito:
// - 222 y 404, los reclutas de la guarida Rocket que saben la contraseña: al entrar con los dos vencidos, el juego da por
//   hecho que ya la tienes y se salta la escena de Lance.
// - Los equipos de revancha por teléfono, que tienen su propio número: el juego usa su marca para saber cuál te toca.
// - Los jefes: el juego no los marca (ver `bosses.ts`).
// - Los combates de la historia que el juego no marca y se rigen por otras marcas (el Anciano Li de la Torre Bellsprout,
//   los científicos del gimnasio de Blaine…): darlos sería dar su escena.

/** Tramos de números seguidos: [primero, último]. */
// prettier-ignore
const RANGES: readonly [number, number][] = [
  [4, 10], [12, 18], [22, 29], [36, 39], [41, 62], [64, 86], [89, 99], [101, 104], [108, 117], [119, 119],
  [121, 137], [139, 140], [143, 154], [156, 157], [159, 159], [178, 179], [181, 184], [186, 193], [195, 206],
  [209, 209], [211, 220], [227, 228], [230, 237], [239, 242], [248, 249], [251, 252], [281, 284], [291, 291],
  [293, 294], [296, 302], [308, 322], [326, 333], [336, 337], [339, 339], [346, 346], [348, 352], [354, 359],
  [362, 371], [373, 374], [378, 384], [386, 386], [388, 393], [395, 403], [405, 415], [419, 425], [427, 429],
  [468, 472], [478, 478], [480, 484], [492, 494], [500, 502], [537, 539], [545, 600], [676, 688], [695, 699],
  [706, 706], [728, 732],
];

export const ORDINARY_TRAINERS: ReadonlySet<number> = new Set(RANGES.flatMap(([from, to]) => Array.from({ length: to - from + 1 }, (_, i) => from + i)));
