// El idioma de la app, en el proceso principal: lo necesita para sus diálogos y para arrancar cada motor (ADR 0075).
import type { Locale } from '@ss-link/core';
import { LOCALES, systemLocale, type LanguageState } from '../locale';

export interface LanguageDeps {
  /** Lo que había guardado: puede ser cualquier cosa. */
  saved: unknown;
  /** Los idiomas del sistema, por orden de preferencia. */
  system(): readonly string[];
  save(choice: Locale | null): void;
}

const valid = (choice: unknown): Locale | null => LOCALES.find((l) => l === choice) ?? null;

export class Language {
  private choice: Locale | null;

  constructor(private readonly deps: LanguageDeps) {
    this.choice = valid(deps.saved);
  }

  get locale(): Locale {
    return this.choice ?? systemLocale(this.deps.system());
  }

  get state(): LanguageState {
    return { choice: this.choice, locale: this.locale };
  }

  /** Lo pide la ventana: lo que no sea un idioma de la app es «como el sistema». */
  choose(choice: unknown): LanguageState {
    this.choice = valid(choice);
    try {
      this.deps.save(this.choice);
    } catch (err) {
      console.error('No se pudo guardar el idioma:', err);
    }
    return this.state;
  }
}
