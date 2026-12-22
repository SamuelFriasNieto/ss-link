// El Alto Mando y Lance (ADR 0057): cada uno reta a los dos de la pareja en su propio juego, y si los dos esperan ante el
// mismo, un solo combate cuenta en las dos partidas. Es un dato del juego sacado de pret (`include/constants/trainers.h`),
// igual en todas las versiones: los números de entrenador no cambian entre idiomas.
import type { League } from '../../duo-battle/league';

/**
 * Cada miembro, por su número normal y el de revancha (el que eligen sus guiones con 8 medallas de Kanto). Se compara por
 * miembro: uno de la pareja puede llevar la revancha y el otro no. El Lance de la Guarida del Dragón (733) no es la Liga.
 */
const members: Readonly<Record<string, readonly number[]>> = {
  'league-will': [245 /* WILL */, 702 /* WILL_2 */],
  'league-koga': [247 /* KOGA */, 703 /* KOGA_2 */],
  'league-bruno': [418 /* BRUNO */, 704 /* BRUNO_2 */],
  'league-karen': [246 /* KAREN */, 705 /* KAREN_2 */],
  'league-lance': [244 /* LANCE */, 701 /* LANCE_2 */],
};

/** `FLAG_GAME_CLEAR`: la partida ha ganado la Liga. La pone el juego al pasar por el Salón de la Fama. */
const cleared = 2404;

/**
 * La Liga, en orden, con la marca que le pone a cada miembro su guion al vencerle en este intento (`FLAG_DEFEATED_*`, de pret
 * `include/constants/flags.h`). Lance no tiene: tras vencerle se sale al Salón de la Fama. El guion de la entrada borra las
 * marcas cada vez que se entra en ella, así que solo dicen lo de este intento.
 */
const order: readonly (readonly [seat: string, flag: number | null])[] = [
  ['league-will', 0xe4],
  ['league-koga', 0xe5],
  ['league-bruno', 0xe6],
  ['league-karen', 0xe7],
  ['league-lance', null],
];

/** Los mapas de la Liga (de pret `include/constants/maps.h`): 300, la entrada con su Centro, y 301 a 305, las salas. */
const maps = { first: 300, last: 305 };

export const LEAGUE: League = { members, cleared, order, maps };
