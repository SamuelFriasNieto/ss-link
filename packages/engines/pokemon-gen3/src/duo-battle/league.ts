// La Liga (ADR 0057): los cuatro del Alto Mando, siempre en el mismo orden, y el campeón. Los números de entrenador, los mapas y las
// marcas son los mismos en todos los idiomas, y en Esmeralda no hay equipos de revancha.

/** El entrenador de cada uno, y la marca de vencido en este intento: la pone su guion al ganar, y se borra al salir. */
const ELITE = [
  { seat: 'league-sidney', trainer: 261, beaten: 0x4fb }, // Sixto
  { seat: 'league-phoebe', trainer: 262, beaten: 0x4fc }, // Fátima
  { seat: 'league-glacia', trainer: 263, beaten: 0x4fd }, // Nívea
  { seat: 'league-drake', trainer: 264, beaten: 0x4fe }, // Dracón
] as const;
/** Plubio. Vencerlo lleva al Hall de la Fama, que ya no es de este intento. */
const CHAMPION = { seat: 'league-wallace', trainer: 335 } as const;
/** Las cinco salas y los cinco pasillos. */
const MAPS = { first: 0x1000, last: 0x1009 } as const;
/** La marca de que la partida ya ha ganado la Liga. */
export const CLEARED = 0x864;

/** El miembro de la Liga de un combate, por sus entrenadores: retan siempre de uno en uno. */
export const seatOf = (trainers: readonly number[]): string | undefined =>
  trainers.length === 1 ? [...ELITE, CHAMPION].find(({ trainer }) => trainer === trainers[0])?.seat : undefined;

/** Los miembros que una partida aún tiene por delante sin salir de la Liga; fuera, ninguno. */
export const aheadOf = (map: number, flag: (id: number) => boolean): string[] =>
  map < MAPS.first || map > MAPS.last ? [] : [...ELITE.filter(({ beaten }) => !flag(beaten)), CHAMPION].map(({ seat }) => seat);
