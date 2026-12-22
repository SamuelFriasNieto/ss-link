// De quién salen los Pokémon de más de cada jefe de Platino (ADR 0047). Números de entrenador de pret
// (`generated/trainers.txt` de pokeplatinum), iguales en todos los idiomas. Contrastado con la tabla de LinkCable (#223):
// en los líderes y Cyrus salen los mismos. La revancha del Alto Mando y de Cintia, y los otros equipos de Saturno, llevan
// las especies de siempre: con ellos no hay Pokémon de más, y solo cuenta el ajuste de niveles.
//
// No están el rival de la Ruta 201, que se pelea a solas (`alone.ts`), ni los equipos con los que lucha a tu lado.

export const BOSSES_ALONE: readonly number[] = [];

/** Cada jefe y su revancha: los líderes, con la de después de la Liga, y el Alto Mando y Cintia, tras detener a Charon. */
export const REMATCHES: readonly (readonly [number, number])[] = [
  [246, 858], // Roco
  [315, 857], // Gardenia
  [318, 860], // Fantina
  [317, 854], // Brega
  [316, 859], // Mananti
  [250, 856], // Acerón
  [319, 853], // Inverna
  [261, 866], // Alecrán
  [262, 867], // Gaia
  [264, 869], // Delos
  [267, 870], // Cintia
];

/** Cada combate, de los siguientes del mismo personaje. El rival, por el inicial con el que juega. */
export const LINES: readonly (readonly number[])[] = [
  [320, 921, 855], // Lectro: gimnasio, Zona de Combate y revancha
  [263, 922, 868], // Fausto: Liga, Zona de Combate y revancha
  [247, 470, 473, 476, 479, 837, 871], // rival con Turtwig: rutas 203 y 209, Pradera, Canal, Liga y dos en la Survival Area
  [248, 471, 474, 477, 480, 838, 872], // con Chimchar
  [249, 472, 475, 478, 481, 839, 873], // con Piplup
  [295, 405, 528, 926], // Venus: Valle Eólico, Lago Veraz, Columna Lanza y Montaña Dura
  [406, 407, 927], // Ceres: Vetusta, Columna Lanza y Montaña Dura
  [408, 409], // Saturno: Caverna Valor y Base Galaxia
  [913, 403, 404], // Helio: Caelestis, Base Galaxia y Mundo Distorsión
];

export const CIRCLES: readonly (readonly number[])[] = [];
