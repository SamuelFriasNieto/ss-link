// Qué datos de un Pokémon se pueden ocultar al enseñarlo. Es una pieza de la familia, sin React: la usan los componentes
// que pintan (`MonSummary`, `PartyList`), las casillas (`MonFieldsPicker`) y cualquier ajuste que guarde una elección.
// Se guarda lo oculto, no lo visible: un dato que se añada más adelante sale visible sin tocar lo guardado.

export const MON_FIELDS = [
  { id: 'level', label: 'Nivel' },
  { id: 'item', label: 'Objeto' },
  { id: 'hp', label: 'PS' },
  { id: 'types', label: 'Tipos' },
  { id: 'nature', label: 'Naturaleza' },
  { id: 'ability', label: 'Habilidad' },
  /** Las columnas Base y Valor de la tabla. */
  { id: 'stats', label: 'Estadísticas' },
  { id: 'ivs', label: 'IVs' },
  { id: 'evs', label: 'EVs' },
  { id: 'moves', label: 'Movimientos' },
] as const;

export type MonField = (typeof MON_FIELDS)[number]['id'];

/** Lo oculto, leído de lo guardado: los que existen, sin repetir y en el orden de las casillas. Null si no es una lista. */
export function parseHiddenFields(v: unknown): MonField[] | null {
  if (!Array.isArray(v)) return null;
  return MON_FIELDS.map((f) => f.id).filter((id) => v.includes(id));
}

/** Si lo oculto impide enseñar lo que aprende por nivel: la lista revelaría sus movimientos y su nivel. */
export const hidesLearnset = (hidden?: readonly MonField[]): boolean => !!hidden && (hidden.includes('moves') || hidden.includes('level'));
