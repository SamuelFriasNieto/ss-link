// Ajustes → Aspecto: el idioma de la app (ADR 0075). Cada idioma, con su propio nombre: quien no entienda el de ahora encuentra el suyo.
import type { Locale } from '@ss-link/core';
import { LOCALES, type LanguageState } from '../locale';
import { texts } from '../texts';

const NAMES: Record<Locale, string> = { es: 'Español', en: 'English', 'pt-BR': 'Português (Brasil)', fr: 'Français' };

/** `playing`: el idioma del motor del juego abierto, que no cambia hasta abrir otro; null, sin juego. */
export function LanguageTab({ language, playing, onPick }: { language: LanguageState; playing: Locale | null; onPick(choice: Locale | null): void }) {
  const t = texts[language.locale].look;
  return (
    <>
      <h3>{t.language}</h3>
      <label>
        {t.appLanguage}
        <select value={language.choice ?? ''} onChange={(e) => onPick(LOCALES.find((l) => l === e.target.value) ?? null)}>
          <option value="">{t.systemLanguage}</option>
          {LOCALES.map((l) => (
            <option key={l} value={l}>
              {NAMES[l]}
            </option>
          ))}
        </select>
      </label>
      {playing !== null && playing !== language.locale && <p>{t.languageNextTime}</p>}
    </>
  );
}
