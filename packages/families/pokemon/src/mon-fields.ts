// Qué datos de un Pokémon se pueden ocultar al enseñarlo. Es una pieza de la familia, sin React: la usan los componentes
// que pintan (`MonSummary`, `PartyList`), las casillas (`MonFieldsPicker`) y cualquier ajuste que guarde una elección.
// Se guarda lo oculto, no lo visible: un dato que se añada más adelante sale visible sin tocar lo guardado.

/** En el orden de las casillas. Cómo se llaman, en `texts.monFields`. */
export const MON_FIELDS = [
  'level',
  'item',
  'hp',
  'types',
  'nature',
  'ability',
  /** Las columnas Base y Valor de la tabla. */
  'stats',
  'ivs',
  'evs',
  'moves',
] as const;

export type MonField = (typeof MON_FIELDS)[number];

/** Lo oculto, leído de lo guardado: los que existen, sin repetir y en el orden de las casillas. Null si no es una lista. */
export function parseHiddenFields(v: unknown): MonField[] | null {
  if (!Array.isArray(v)) return null;
  return MON_FIELDS.filter((id) => v.includes(id));
}

/** Si lo oculto impide enseñar lo que aprende por nivel: la lista revelaría sus movimientos y su nivel. */
export const hidesLearnset = (hidden?: readonly MonField[]): boolean => !!hidden && (hidden.includes('moves') || hidden.includes('level'));
