// Las cuentas de la experiencia comunes a los motores: la parte de los que no combaten (ADR 0044) y el tope de nivel
// (ADR 0056).
import type { LevelCapInfo } from './capabilities';

/** La parte, en 1024 partes: el procesador de la DS no divide. */
export const SHARE_BITS = 10;
export const shareFactor = (percent: number): number => Math.round((percent << SHARE_BITS) / 100);
/** Lo que se puede pedir a `EXP_SHARE`, sin contar el 0, que es apagado. */
export const isSharePercent = (percent: number): boolean => Number.isInteger(percent) && percent > 0 && percent <= 100;

/** La misma cuenta que hace el código que va en el juego, para los combates en pareja. */
export function benchExp(exp: number, percent: number): number {
  return exp > 0 && percent > 0 ? Math.max(1, (exp * shareFactor(percent)) >>> SHARE_BITS) : 0;
}

/** A quién se espera con cada número de medallas, y el nivel más alto de su equipo. */
export type Leaders = readonly (readonly [name: string, level: number])[];

/** `badges`: las medallas, un bit cada una. Va por cuántas hay, no por cuáles. El tope no baja al ganar una. */
export function capFor(leaders: Leaders, badges: number, offset: number | null): LevelCapInfo {
  let count = 0;
  for (let bits = badges & 0xffff; bits; bits &= bits - 1) count++;
  const [leader, level] = leaders[count];
  const highest = Math.max(...leaders.slice(0, count + 1).map(([, n]) => n));
  return { leader, level, limit: offset === null ? null : Math.max(1, Math.min(100, highest + offset)) };
}
