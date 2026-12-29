import type { MapItemKind } from '@ss-link/family-pokemon';

export const es = {
  kinds: { ball: 'En el suelo', hidden: 'Ocultos', gift: 'Regalos' } satisfies Record<MapItemKind, string>,
  /** Una clase de un juego que esta versión de la app aún no conoce (ADR 0067). */
  otherKind: 'Otros',
  groupLeft: (group: string, left: number, total: number) => `${group} · quedan ${left} de ${total}`,
  allItems: (left: number, total: number) => `Todos los objetos: quedan ${left} de ${total}`,
  /** Uno oculto, sin decir cuál es. */
  hiddenItem: 'Objeto oculto',
  nameHidden: 'Nombrar ocultos',
  /** Dónde está cada uno, detrás de su nombre. */
  taken: 'cogido',
  gift: 'regalo',
  here: 'aquí',
  steps: (n: number, way: string) => `${n} ${n === 1 ? 'paso' : 'pasos'} ${way}`,
  /** Hacia dónde queda. */
  ways: {
    right: 'a la derecha',
    downRight: 'abajo a la derecha',
    down: 'abajo',
    downLeft: 'abajo a la izquierda',
    left: 'a la izquierda',
    upLeft: 'arriba a la izquierda',
    up: 'arriba',
    upRight: 'arriba a la derecha',
  },
};

export type Texts = typeof es;
