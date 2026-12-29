// La Liga de X e Y (ADR 0057), sacada de los guiones de sus mapas, idénticos en los dos juegos. Al Alto Mando se le reta en
// cualquier orden, y después espera Dianta. Los entrenadores son los mismos siempre: no hay equipos de revancha.

/** El entrenador de cada uno del Alto Mando, y la marca de vencido en este intento: la pone su guion al ganar y la borra el de la entrada. */
const ELITE = [
  { seat: 'league-malva', trainer: 269, beaten: 375 },
  { seat: 'league-siebold', trainer: 271, beaten: 376 }, // Narciso
  { seat: 'league-wikstrom', trainer: 187, beaten: 377 }, // Tileo
  { seat: 'league-drasna', trainer: 270, beaten: 378 }, // Drácena
] as const;
/** Dianta. Vencerla lleva al Salón de la Fama, que ya no es de este intento. */
const CHAMPION = { seat: 'league-diantha', trainer: 276 } as const;
/** De la entrada a la sala de Dianta. */
const MAPS = { first: 245, last: 256 } as const;
/** La marca de que la partida ya ha ganado la Liga. La pone el Salón de la Fama. */
export const CLEARED = 2640;

/** El miembro de la Liga de un combate, por sus entrenadores: retan siempre de uno en uno. */
export const seatOf = (trainers: readonly number[]): string | undefined =>
  trainers.length === 1 ? [...ELITE, CHAMPION].find(({ trainer }) => trainer === trainers[0])?.seat : undefined;

/** Los miembros que una partida aún tiene por delante sin salir de la Liga; fuera, ninguno. */
export const aheadOf = (map: number, flag: (id: number) => boolean): string[] =>
  map < MAPS.first || map > MAPS.last ? [] : [...ELITE.filter(({ beaten }) => !flag(beaten)), CHAMPION].map(({ seat }) => seat);
