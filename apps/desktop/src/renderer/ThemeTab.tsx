// Ajustes → Aspecto: los colores de la app. Cada muestra se pinta con los suyos (style.css).
import type { Locale } from '@ss-link/core';
import { texts } from '../texts';
import { THEMES, type ThemeId } from './themes';

export function ThemeTab({ theme, locale, onPick }: { theme: ThemeId; locale: Locale; onPick(theme: ThemeId): void }) {
  return (
    <div className="themes">
      {THEMES.map((id) => (
        <button key={id} type="button" aria-pressed={theme === id} onClick={() => onPick(id)}>
          <i data-theme={id} aria-hidden="true">
            <i />
            <i />
          </i>
          {texts[locale].look.themes[id]}
        </button>
      ))}
    </div>
  );
}
