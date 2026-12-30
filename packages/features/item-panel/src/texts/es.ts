import type { MapItemKind } from '@ss-link/family-pokemon';

export const es = {
  kinds: { ball: 'En el suelo', hidden: 'Ocultos', gift: 'Regalos', berry: 'Bayas' } satisfies Record<MapItemKind, string>,
  /** Una clase de un juego que esta versión de la app aún no conoce (ADR 0067). */
  otherKind: 'Otros',
  groupLeft: (group: string, left: number, total: number) => `${group} · quedan ${left} de ${total}`,
  allItems: (left: number, total: number) => `Todos los objetos: quedan ${left} de ${total}`,
  /** Uno oculto, sin decir cuál es. */
  hiddenItem: 'Objeto oculto',
  nameHidden: 'Nombrar ocultos',
  /** Dónde está cada uno, detrás de su nombre. */
  taken: 'cogido',
  /** El árbol que ahora no tiene ninguna madura. */
  noBerries: 'sin bayas',
  gift: 'regalo',
};

export type Texts = typeof es;
