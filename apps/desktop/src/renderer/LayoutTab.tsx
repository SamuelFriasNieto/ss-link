// Ajustes → Aspecto: qué paneles tiene la columna, y qué llevan dentro «Dónde estás» y la sala.
import { PANEL_NAMES, PARTS } from './layout';
import type { Settings } from './settings';

const toggled = (list: readonly string[], id: string) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);

export function LayoutTab({ settings: s, onChange }: { settings: Settings; onChange(patch: Partial<Settings>): void }) {
  const shown = (id: string) => !s.hiddenPanels.includes(id);
  const toggle = (id: string, disabled: boolean) => (
    <label key={id}>
      <input type="checkbox" checked={shown(id)} disabled={disabled} onChange={() => onChange({ hiddenPanels: toggled(s.hiddenPanels, id) })} />
      {PANEL_NAMES[id]}
    </label>
  );
  return (
    <>
      <h3>Columna</h3>
      <label>
        <input type="checkbox" checked={s.column} onChange={() => onChange({ column: !s.column })} />
        Mostrar la columna
      </label>
      {Object.entries(PARTS).map(([id, parts]) => (
        <div key={id} className="parts">
          {toggle(id, !s.column)}
          <div>{parts.map((part) => toggle(part, !s.column || !shown(id)))}</div>
        </div>
      ))}
      <p className="muted">Cada panel sale cuando tiene algo que enseñar. Las preguntas de pareja salen aunque ocultes la sala.</p>
    </>
  );
}
