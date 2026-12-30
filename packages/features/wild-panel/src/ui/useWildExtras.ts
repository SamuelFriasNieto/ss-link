import type { WildExtra } from '@ss-link/family-pokemon';
import { useState } from 'react';

/** Dónde se recuerda qué se ha pedido ver, para todos los juegos. De fábrica, nada. */
export const WILD_EXTRAS_STORAGE_KEY = 'sslink.wildExtras';

function load(): string[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(WILD_EXTRAS_STORAGE_KEY) ?? '[]');
    return Array.isArray(saved) ? saved.filter((e) => typeof e === 'string') : [];
  } catch {
    return [];
  }
}

export interface WildExtras {
  has(extra: WildExtra): boolean;
  /** Pide o quita varios a la vez. Los demás se quedan como estaban, también los que tiene otro juego. */
  set(extras: readonly WildExtra[], on: boolean): void;
}

/** Lo que el jugador ha pedido ver de lo que de fábrica se calla (ADR 0060). */
export function useWildExtras(): WildExtras {
  const [chosen, setChosen] = useState(load);
  return {
    has: (extra) => chosen.includes(extra),
    set(extras, on) {
      const others = chosen.filter((e) => !(extras as readonly string[]).includes(e));
      const next = on ? [...others, ...extras] : others;
      setChosen(next);
      try {
        localStorage.setItem(WILD_EXTRAS_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Sin almacenamiento, la elección dura hasta cerrar la ventana.
      }
    },
  };
}
