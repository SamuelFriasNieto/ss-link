// La pestaña Disposición: qué controles tiene la barra, qué paneles tiene la columna y en qué orden, y qué llevan «Dónde estás» y la sala.
import { Fragment, useRef } from 'react';
import { IN_HERE } from './features';
import { movePanel, PANEL_NAMES, panelOrder, ROOM_PARTS, TOOLS } from './layout';
import { DEFAULTS, type Settings } from './settings';

const toggled = (list: readonly string[], id: string) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);

export function LayoutTab({ settings: s, onChange }: { settings: Settings; onChange(patch: Partial<Settings>): void }) {
  const dragged = useRef<string | null>(null);
  const order = panelOrder(s.panelOrder);
  const move = (id: string, to: number) => onChange({ panelOrder: movePanel(order, id, to) });
  return (
    <div className="layout">
      <h3>Barra</h3>
      <div className="tools">
        {TOOLS.map(({ id, label }) => (
          <label key={id}>
            <input type="checkbox" checked={!s.hiddenTools.includes(id)} onChange={() => onChange({ hiddenTools: toggled(s.hiddenTools, id) })} />
            {label}
          </label>
        ))}
      </div>
      <p className="muted">Sus atajos de teclado siguen valiendo. Si dejas fija la hora del juego, su control sale siempre.</p>
      <h3>Columna</h3>
      <label>
        <input type="checkbox" checked={s.column} onChange={() => onChange({ column: !s.column })} />
        Mostrar la columna
      </label>
      <ul>
        {order.map((id, i) => {
          const name = PANEL_NAMES[id];
          return (
            <li
              key={id}
              draggable
              onDragStart={() => (dragged.current = id)}
              onDragEnd={() => (dragged.current = null)}
              onDragOver={(e) => {
                if (!dragged.current) return;
                e.preventDefault(); // se puede soltar aquí
                if (dragged.current !== id) move(dragged.current, i);
              }}
            >
              <span className="grip" aria-hidden="true">
                ≡
              </span>
              <label>
                <input type="checkbox" checked={!s.hiddenPanels.includes(id)} onChange={() => onChange({ hiddenPanels: toggled(s.hiddenPanels, id) })} />
                {name}
              </label>
              {/* En los extremos no se desactivan: se perdería el foco de quien va con el teclado. */}
              <button type="button" aria-label={`Subir ${name}`} title="Subir" aria-disabled={i === 0} onClick={() => move(id, i - 1)}>
                ↑
              </button>
              <button type="button" aria-label={`Bajar ${name}`} title="Bajar" aria-disabled={i === order.length - 1} onClick={() => move(id, i + 1)}>
                ↓
              </button>
            </li>
          );
        })}
      </ul>
      <p className="muted">Arrastra un panel para moverlo. Cada uno sale cuando tiene algo que enseñar; las preguntas de pareja salen aunque ocultes la sala.</p>
      {[
        { title: 'En «Dónde estás»', ids: Object.keys(IN_HERE) },
        { title: 'En la sala', ids: ROOM_PARTS },
      ].map(({ title, ids }) => (
        <Fragment key={title}>
          <h3>{title}</h3>
          <div className="tools">
            {ids.map((id) => (
              <label key={id}>
                <input type="checkbox" checked={!s.hiddenPanels.includes(id)} onChange={() => onChange({ hiddenPanels: toggled(s.hiddenPanels, id) })} />
                {PANEL_NAMES[id]}
              </label>
            ))}
          </div>
        </Fragment>
      ))}
      <div className="actions">
        <button
          type="button"
          onClick={() => {
            const { column, panelOrder, hiddenPanels, hiddenTools } = DEFAULTS;
            onChange({ column, panelOrder, hiddenPanels, hiddenTools });
          }}
        >
          Restaurar disposición
        </button>
      </div>
    </div>
  );
}
