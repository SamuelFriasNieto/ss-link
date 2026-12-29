/** La Liga de un juego (ADR 0057). */
export interface League {
  /** Los números de entrenador de cada miembro. */
  members: Readonly<Record<string, readonly number[]>>;
  /** La marca de que la partida ya la ha ganado. */
  cleared: number;
  /** El Alto Mando, con la marca de vencido en este intento y la sala de cada uno. */
  elite: readonly { seat: string; flag: number; map: number }[];
  /** Los dos del final la primera vez, y la variable que dice si ya se ha vencido al primero. */
  first: { seats: readonly [string, string]; variable: number; beaten: number };
  /** El del final desde la segunda. */
  champion: string;
  /** Sus mapas, el primero y el último de cada parte. */
  maps: readonly (readonly [first: number, last: number])[];
}

/** Cómo va una partida: en qué mapa, si está ocupada, y sus marcas y variables. */
export interface Progress {
  map: number;
  busy: boolean;
  flag(id: number): boolean;
  variable(id: number): number;
}

/** El miembro de la Liga de un combate, por sus entrenadores: retan siempre de uno en uno. */
export function seatOf({ members }: League, trainers: readonly number[]): string | undefined {
  if (trainers.length !== 1) return undefined;
  return Object.keys(members).find((seat) => members[seat].includes(trainers[0]));
}

/**
 * Los miembros que una partida aún tiene por delante sin salir de la Liga; fuera, ninguno. La marca de uno del Alto Mando se
 * pone antes de su combate: hasta que el jugador queda libre en su sala, sigue por delante.
 */
export function aheadOf({ cleared, elite, first, champion, maps }: League, { map, busy, flag, variable }: Progress): string[] {
  if (!maps.some(([from, to]) => map >= from && map <= to)) return [];
  const left = elite.filter((m) => !flag(m.flag) || (busy && m.map === map)).map((m) => m.seat);
  if (flag(cleared)) return [...left, champion];
  return [...left, ...(variable(first.variable) < first.beaten ? first.seats : [first.seats[1]])];
}
