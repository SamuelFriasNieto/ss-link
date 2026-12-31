// En qué idioma va la app (ADR 0075): el que elige el jugador en Ajustes → Aspecto o, sin elegir, el del sistema.
import type { Locale } from '@ss-link/core';
import { texts } from './texts';

/** El de quien no tiene el sistema en ningún idioma de la app. */
export const DEFAULT_LOCALE: Locale = 'en';

export const LOCALES = Object.keys(texts) as Locale[];

/** Lo elegido (null: como el sistema) y el idioma que sale de ello. */
export interface LanguageState {
  choice: Locale | null;
  locale: Locale;
}

const language = (tag: string) => tag.toLowerCase().split('-')[0];

/** El primer idioma del sistema (`es-ES`, `en-GB`…, por orden de preferencia) que tenga la app. No mira el país: `pt-PT` es `pt-BR`. */
export function systemLocale(system: readonly string[]): Locale {
  const known = system.map((tag) => LOCALES.find((l) => language(l) === language(tag)));
  return known.find((l) => l !== undefined) ?? DEFAULT_LOCALE;
}
