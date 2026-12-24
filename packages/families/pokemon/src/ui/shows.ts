import { useEffect, useRef } from 'react';

/**
 * Lo que enseña ahora una interfaz de «Dónde estás» (ADR 0022): nada, algo junto a las demás, o algo que se queda solo mientras
 * dura (el rival en combate, los resultados de una búsqueda). Quién sale junto a quién lo decide la app: una interfaz no sabe
 * de las demás.
 */
export type Shows = 'nothing' | 'some' | 'all';

/** Le dice a la app qué enseña la interfaz, cada vez que cambia. */
export function useShows(tell: (what: Shows) => void, what: Shows): void {
  const latest = useRef(tell);
  latest.current = tell;
  useEffect(() => latest.current(what), [what]);
  useEffect(() => () => latest.current('nothing'), []);
}
