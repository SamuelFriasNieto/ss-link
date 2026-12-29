import type { RepelMode } from '@ss-link/family-pokemon';

export const es = {
  /** Por qué no se puede, al pasar el ratón. */
  unsupported: 'Este juego no permite el repelente constante',
  label: 'Repelente',
  modes: { off: 'No', weak: 'Débiles', all: 'Todos' } satisfies Record<RepelMode, string>,
  /** Al pasar el ratón: qué es y qué hace cada modo, uno por línea. */
  help: 'Repelente constante\nDébiles: evita a los salvajes de nivel inferior al primero de tu equipo\nTodos: al andar no sale ningún salvaje',
};

export type Texts = typeof es;
