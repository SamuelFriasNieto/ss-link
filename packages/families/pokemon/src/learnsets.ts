// Lo que aprende un Pokémon por nivel, de la lógica a la interfaz (ADR 0066). Lo pide la interfaz al abrir la lista, y la
// lógica contesta siempre, con null si no se puede leer.
import { isUnavailable, type Unavailable } from '@ss-link/core';
import type { LearnedMove, Learnsets } from './capabilities';
import { MAX_SPECIES_GEN5 } from './gen5/pk5';

const FORM_MAX = 31;

/** De la interfaz a la lógica: qué aprende esta especie, con esta forma. */
export interface LearnsetRequest {
  t: 'learnset';
  species: number;
  form: number;
}

/** De la lógica a la interfaz: la lista de esa especie y esa forma, por nivel, o null si no se pudo leer. */
export interface LearnsetMsg {
  t: 'learnset';
  species: number;
  form: number;
  moves: LearnedMove[] | null;
}

const within = (x: unknown, min: number, max: number) => Number.isInteger(x) && (x as number) >= min && (x as number) <= max;

/** Contesta una petición de la interfaz. */
export async function serveLearnset(reader: Learnsets | Unavailable, { species, form }: LearnsetRequest, post: (m: LearnsetMsg) => void): Promise<void> {
  const valid = within(species, 1, MAX_SPECIES_GEN5) && within(form, 0, FORM_MAX);
  const moves = !valid || isUnavailable(reader) ? null : await reader.of(species, form).catch(() => null);
  post({ t: 'learnset', species, form, moves });
}
