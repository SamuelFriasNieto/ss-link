// De quién salen los Pokémon de más de cada jefe de Diamante (ADR 0047). Los números de entrenador son los de Platino, y los
// equipos, los de la ROM de Diamante, que llega hasta el 849: no hay revanchas ni equipos de la Zona de Combate.
//
// No están los equipos con los que el rival o tu compañero de Serbal luchan a tu lado.

/** Con un solo equipo en todo el juego no hay de dónde sacar Pokémon de más: solo cuenta el ajuste de niveles, como en el Alto Mando de Platino. */
export const BOSSES_ALONE: readonly number[] = [
  246, // Roco
  315, // Gardenia
  317, // Brega
  316, // Mananti
  318, // Fantina
  250, // Acerón
  319, // Inverna
  320, // Lectro
  261, // Alecrán
  262, // Gaia
  263, // Fausto
  264, // Delos
  267, // Cintia
];

export const REMATCHES: readonly (readonly [number, number])[] = [];

/** Cada combate, de los siguientes del mismo personaje. El rival, por el inicial con el que juega. */
export const LINES: readonly (readonly number[])[] = [
  [247, 470, 473, 476, 479], // rival con Turtwig: Ruta 203, Corazón, Pradera, Canal y Liga
  [248, 471, 474, 477, 480], // con Chimchar
  [249, 472, 475, 478, 481], // con Piplup
  [295, 405, 528], // Venus: Valle Eólico, Lago Veraz y Columna Lanza
  [406, 407], // Ceres: Vetusta y Columna Lanza
  [408, 409], // Saturno: Lago Valor y Base Galaxia
  [403, 404], // Helio: Base Galaxia y Columna Lanza
];

export const CIRCLES: readonly (readonly number[])[] = [];
