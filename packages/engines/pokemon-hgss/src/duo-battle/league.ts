// El Alto Mando y Lance (ADR 0057): cada uno reta a los dos de la pareja en su propio juego, y si los dos esperan ante el
// mismo, un solo combate cuenta en las dos partidas. Es un dato del juego sacado de pret (`include/constants/trainers.h`),
// igual en todas las versiones: los números de entrenador no cambian entre idiomas.

/**
 * Cada miembro, por su número normal y el de revancha (el que eligen sus guiones con 8 medallas de Kanto). Se compara por
 * miembro: uno de la pareja puede llevar la revancha y el otro no. El Lance de la Guarida del Dragón (733) no es la Liga.
 */
const MEMBERS: Readonly<Record<string, readonly number[]>> = {
  'league-will': [245 /* WILL */, 702 /* WILL_2 */],
  'league-koga': [247 /* KOGA */, 703 /* KOGA_2 */],
  'league-bruno': [418 /* BRUNO */, 704 /* BRUNO_2 */],
  'league-karen': [246 /* KAREN */, 705 /* KAREN_2 */],
  'league-lance': [244 /* LANCE */, 701 /* LANCE_2 */],
};

/** `FLAG_GAME_CLEAR`: la partida ha ganado la Liga. La pone el juego al pasar por el Salón de la Fama. */
export const GAME_CLEAR = 2404;

/** El miembro de la Liga de un combate, por sus entrenadores: los de la Liga retan siempre de uno en uno. */
export function seatOf(trainers: readonly number[]): string | undefined {
  if (trainers.length !== 1) return undefined;
  return Object.keys(MEMBERS).find((seat) => MEMBERS[seat].includes(trainers[0]));
}

/**
 * La Liga, en orden, con la marca que le pone a cada miembro su guion al vencerle en este intento (`FLAG_DEFEATED_*`, de pret
 * `include/constants/flags.h`). Lance no tiene: tras vencerle se sale al Salón de la Fama. El guion de la entrada borra las
 * marcas cada vez que se entra en ella, así que solo dicen lo de este intento.
 */
const ORDER: readonly (readonly [seat: string, flag: number | null])[] = [
  ['league-will', 0xe4],
  ['league-koga', 0xe5],
  ['league-bruno', 0xe6],
  ['league-karen', 0xe7],
  ['league-lance', null],
];

/** Los mapas de la Liga (de pret `include/constants/maps.h`): 300, la entrada con su Centro, y 301 a 305, las salas. */
const LEAGUE_MAPS = { first: 300, last: 305 };

/**
 * Los miembros que una partida aún tiene por delante sin salir de la Liga (ADR 0057): en ella, los que no tienen su marca de
 * vencido; fuera (o sin saber dónde está), ninguno. Al perder ante un miembro se vuelve al Centro de la entrada (el 300, si
 * fue el último en el que se curó), y al entrar en ella el juego borra las marcas: le vuelven a quedar todos.
 */
export function aheadOf(mapId: number | null, beaten: (flag: number) => boolean): string[] {
  if (mapId === null || mapId < LEAGUE_MAPS.first || mapId > LEAGUE_MAPS.last) return [];
  return ORDER.filter(([, flag]) => flag === null || !beaten(flag)).map(([seat]) => seat);
}
