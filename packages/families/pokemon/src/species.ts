import type { Locale } from '@ss-link/core';
import es from '../data/species-es.json';
import fr from '../data/species-fr.json';

/** En inglés y en portugués se llaman como en español. */
const NAMES: Record<Locale, readonly string[]> = { es, en: es, 'pt-BR': es, fr };

/** Nombre de una especie (1–721) en ese idioma, o `#id` si no se conoce. */
export function speciesName(id: number, locale: Locale = 'es'): string {
  return (id > 0 && NAMES[locale][id]) || `#${id}`;
}
