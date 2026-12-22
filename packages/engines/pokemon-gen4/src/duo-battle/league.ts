import { LEAGUE_MAPS, MEMBERS, ORDER } from '../tables';
export { GAME_CLEAR } from '../tables';

/** El miembro de la Liga de un combate, por sus entrenadores: los de la Liga retan siempre de uno en uno. */
export function seatOf(trainers: readonly number[]): string | undefined {
  if (trainers.length !== 1) return undefined;
  return Object.keys(MEMBERS).find((seat) => MEMBERS[seat].includes(trainers[0]));
}

/**
 * Los miembros que una partida aún tiene por delante sin salir de la Liga (ADR 0057): en ella, los que no tienen su marca de
 * vencido; fuera (o sin saber dónde está), ninguno. Al perder ante un miembro se vuelve al Centro de la entrada (el 300, si
 * fue el último en el que se curó), y al entrar en ella el juego borra las marcas: le vuelven a quedar todos.
 */
export function aheadOf(mapId: number | null, beaten: (flag: number) => boolean): string[] {
  if (mapId === null || mapId < LEAGUE_MAPS.first || mapId > LEAGUE_MAPS.last) return [];
  return ORDER.filter(([, flag]) => flag === null || !beaten(flag)).map(([seat]) => seat);
}
