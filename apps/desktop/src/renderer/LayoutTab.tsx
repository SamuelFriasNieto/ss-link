// Ajustes → Aspecto: qué paneles tiene la columna, y qué llevan dentro «Dónde estás» y la sala.
import type { Locale } from '@ss-link/core';
import { lookup, texts } from '../texts';
import { PARTS } from './layout';
import type { Settings } from './settings';

const toggled = (list: readonly string[], id: string) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);

export function LayoutTab({ settings: s, locale, onChange }: { settings: Settings; locale: Locale; onChange(patch: Partial<Settings>): void }) {
  const t = texts[locale].look;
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
      <label>
        <input type="checkbox" checked={s.column} onChange={() => onChange({ column: !s.column })} />
        {t.showColumn}
      </label>
      {Object.entries(PARTS).map(([id, parts]) => (
        <div key={id} className="parts">
          {toggle(id, !s.column)}
          <div>{parts.map((part) => toggle(part, !s.column || !shown(id)))}</div>
        </div>
      ))}
      <p className="muted">{t.hint}</p>
    </>
  );
}
