/** La Liga de un programa (ADR 0057). */
export interface League {
  /** Los números de entrenador de cada miembro: el normal y el de revancha. */
  members: Readonly<Record<string, readonly number[]>>;
  /** La marca de que la partida ya la ha ganado. */
  cleared: number;
  /** En orden, con la marca de vencido en este intento, si la tiene. */
  order: readonly (readonly [seat: string, flag: number | null])[];
  /** Sus mapas, el primero y el último. */
  maps: { first: number; last: number };
}

/** El miembro de la Liga de un combate, por sus entrenadores: los de la Liga retan siempre de uno en uno. */
export function seatOf({ members }: League, trainers: readonly number[]): string | undefined {
  if (trainers.length !== 1) return undefined;
  return Object.keys(members).find((seat) => members[seat].includes(trainers[0]));
}

/**
 * Los miembros que una partida aún tiene por delante sin salir de la Liga (ADR 0057): en ella, los que no tienen su marca de
 * vencido; fuera (o sin saber dónde está), ninguno. Al perder ante un miembro se vuelve al Centro de la entrada (el 300, si
 * fue el último en el que se curó), y al entrar en ella el juego borra las marcas: le vuelven a quedar todos.
 */
export function aheadOf({ maps, order }: League, mapId: number | null, beaten: (flag: number) => boolean): string[] {
  if (mapId === null || mapId < maps.first || mapId > maps.last) return [];
  return order.filter(([, flag]) => flag === null || !beaten(flag)).map(([seat]) => seat);
}
