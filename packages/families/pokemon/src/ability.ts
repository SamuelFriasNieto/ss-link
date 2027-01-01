import type { Locale } from '@ss-link/core';
import es from '../data/abilities-es.json';
import fr from '../data/abilities-fr.json';

/** La app no las tiene en inglés ni en portugués: salen en español (ADR 0042). */
const NAMES: Record<Locale, readonly string[]> = { es, en: es, 'pt-BR': es, fr };

/** Nombre de una habilidad (1–191, hasta la 6.ª generación) en ese idioma, o null si no lo es. */
export function abilityName(id: number, locale: Locale = 'es'): string | null {
  return Number.isInteger(id) && id > 0 ? NAMES[locale][id] || null : null;
}
