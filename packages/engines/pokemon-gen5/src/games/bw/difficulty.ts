// De quién salen los Pokémon de más de cada jefe de Blanco y Negro (ADR 0047). Números de entrenador de la ROM, iguales en
// los dos juegos y en todos los idiomas.
//
// No están los de Cheren y Bel en el cuarto (53 a 55 y 59 a 61), que se pelean a solas, salvo como primeros de su línea.

/** Con un solo equipo en todo el juego no hay de dónde sacar Pokémon de más: solo cuenta el ajuste de niveles, como en los líderes de Diamante. */
export const BOSSES_ALONE: readonly number[] = [
  11,
  12,
  13, // Zeo, Millo y Maíz
  21, // Aloe
  22, // Camus
  23, // Camila
  24, // Yakón
  25, // Gerania
  131, // Junco
  132,
  133, // Iris y Lirio
  232, // Ghechis
  407, // Mirto
  567, // Cintia
];

/** El Alto Mando, y su revancha tras la Liga. */
export const REMATCHES: readonly (readonly [number, number])[] = [
  [228, 563], // Anís
  [229, 564], // Lotto
  [230, 565], // Aza
  [231, 566], // Catleya
];

/** Cada combate, de los siguientes del mismo personaje. Cheren y Bel, por el inicial con el que juegan. */
export const LINES: readonly (readonly number[])[] = [
  [53, 287, 56, 403, 90, 539, 588, 591], // Cheren con Tepig
  [54, 288, 57, 404, 91, 540, 589, 592], // con Oshawott
  [55, 289, 58, 405, 92, 541, 590, 593], // con Snivy
  [59, 498, 507, 491, 494, 594], // Bel con Oshawott
  [60, 499, 508, 492, 495, 595], // con Snivy
  [61, 500, 509, 493, 496, 596], // con Tepig
  [587], // N en su castillo, con Zekrom (Blanco): lo demás, como el otro
  [64, 65, 89, 218, 586], // N, hasta su castillo, con Reshiram (Negro)
];

export const CIRCLES: readonly (readonly number[])[] = [];

/** Reshiram y Zekrom, los de N: no salen de más en sus combates de antes. */
export const LEGENDS: ReadonlySet<number> = new Set([643, 644]);
