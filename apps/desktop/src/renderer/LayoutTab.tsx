// Ajustes → Aspecto: qué paneles tiene la columna, y qué llevan dentro «Dónde estás» y la sala.
import type { Locale } from '@ss-link/core';
import { lookup, texts } from '../texts';
import { PARTS } from './layout';
import type { Settings } from './settings';

const toggled = (list: readonly string[], id: string) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);

/** `columnOver`: en una ventana pequeña, la columna se abre y se cierra con su icono, y aquí no hay nada que elegir de ella entera. */
export function LayoutTab({
  settings: s,
  locale,
  columnOver,
  onChange,
}: {
  settings: Settings;
  locale: Locale;
  columnOver?: boolean;
  onChange(patch: Partial<Settings>): void;
}) {
  const t = texts[locale].look;
  const column = columnOver || s.column;
  const shown = (id: string) => !s.hiddenPanels.includes(id);
  const toggle = (id: string, disabled: boolean) => (
    <label key={id}>
      <input type="checkbox" checked={shown(id)} disabled={disabled} onChange={() => onChange({ hiddenPanels: toggled(s.hiddenPanels, id) })} />
      {lookup(texts[locale].panels, id)}
    </label>
  );
  return (
    <>
      <h3>{t.column}</h3>
      {!columnOver && (
        <label>
          <input type="checkbox" checked={s.column} onChange={() => onChange({ column: !s.column })} />
          {t.showColumn}
        </label>
      )}
      {Object.entries(PARTS).map(([id, parts]) => (
        <div key={id} className="parts">
          {toggle(id, !column)}
          <div>{parts.map((part) => toggle(part, !column || !shown(id)))}</div>
        </div>
      ))}
      <p className="muted">{t.hint}</p>
    </>
  );
}
