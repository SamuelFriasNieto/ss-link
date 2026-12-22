// El Alto Mando y Cintia (ADR 0057). Números, marcas y mapas de pret (`generated/trainers.txt`, `vars_flags.txt` y
// `map_headers.txt` de pokeplatinum), iguales en todos los idiomas.
import type { League } from '../../duo-battle/league';

/**
 * Cada miembro, por su número normal y el de revancha, que eligen sus guiones tras detener a Charon
 * (`FLAG_ARRESTED_CHARON_STARK_MOUNTAIN`). Uno de la pareja puede llevar la revancha y el otro no.
 */
const members: Readonly<Record<string, readonly number[]>> = {
  'league-aaron': [261, 866], // Alecrán
  'league-bertha': [262, 867], // Gaia
  'league-flint': [263, 868], // Fausto
  'league-lucian': [264, 869], // Delos
  'league-cynthia': [267, 870], // Cintia
};

/** `FLAG_GAME_COMPLETED`: la pone el juego al pasar por el Salón de la Fama. */
const cleared = 2404;

/**
 * En orden, con las marcas `FLAG_DEFEATED_*`, que el guion de la entrada borra al llegar. A Cintia su guion también le pone
 * una (180), pero nadie la borra: con ella, tras la primera Liga nunca más estaría por delante.
 */
const order: readonly (readonly [seat: string, flag: number | null])[] = [
  ['league-aaron', 176],
  ['league-bertha', 177],
  ['league-flint', 178],
  ['league-lucian', 179],
  ['league-cynthia', null],
];

/** 175, la entrada con su Centro, y 176 a 185, las salas, cada una con su ascensor delante. */
const maps = { first: 175, last: 185 };

export const LEAGUE: League = { members, cleared, order, maps };
