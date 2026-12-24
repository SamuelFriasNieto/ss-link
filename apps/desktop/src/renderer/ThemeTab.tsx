// Ajustes → Aspecto: los colores de la app. Cada muestra se pinta con los suyos (style.css).
import { THEMES, type ThemeId } from './themes';

export function ThemeTab({ theme, onPick }: { theme: ThemeId; onPick(theme: ThemeId): void }) {
  return (
    <div className="themes">
      {THEMES.map(({ id, label }) => (
        <button key={id} type="button" aria-pressed={theme === id} onClick={() => onPick(id)}>
          <i data-theme={id} aria-hidden="true">
            <i />
            <i />
          </i>
          {label}
        </button>
      ))}
    </div>
  );
}
