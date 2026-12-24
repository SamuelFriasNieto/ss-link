import { type ReactNode, useEffect, useRef } from 'react';

/**
 * Lo que enseña ahora una interfaz de la tira: nada, algo junto a las demás, algo en la tira pero con la tarjeta para ella
 * sola (los resultados de una búsqueda), o todo para ella (el rival en combate).
 */
export type StripShows = 'nothing' | 'some' | 'card' | 'all';

/**
 * El sitio de una interfaz en la tira bajo el juego (ADR 0022). Lo que devuelve va en la tira; lo que pase por `card`, en la
 * tarjeta de los detalles. Quién sale junto a quién lo decide la app: una interfaz no sabe de las demás.
 */
export interface StripSlot {
  /** Pone algo en la tarjeta; null si está cerrada. */
  card: ((content: ReactNode) => ReactNode) | null;
  /** Abre o cierra la tarjeta. */
  open(on: boolean): void;
  shows(what: StripShows): void;
}

/** Le dice a la app qué enseña la interfaz, cada vez que cambia. */
export function useShows(slot: StripSlot, what: StripShows): void {
  const latest = useRef(slot);
  latest.current = slot;
  useEffect(() => latest.current.shows(what), [what]);
  useEffect(() => () => latest.current.shows('nothing'), []);
}
