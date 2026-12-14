// La ventana Ajustes: pestañas, y lo que haya en la elegida. Es de la app: se abre también sin juego.
import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';

export interface SettingsTab {
  id: string;
  label: string;
  /** Null: la pestaña aún no tiene nada. */
  content: ReactNode;
}

export function SettingsWindow({ tabs, onClose }: { tabs: readonly SettingsTab[]; onClose(): void }) {
  const [at, setAt] = useState(0);
  const dialog = useRef<HTMLDivElement>(null);
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);
  const close = useRef(onClose);
  close.current = onClose;

  useEffect(() => dialog.current?.focus(), []);

  useEffect(() => {
    // Sin captura: una pestaña que use Esc para algo suyo (cancelar una tecla) lo coge antes y lo para.
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.code !== 'Escape') return;
      e.preventDefault();
      close.current();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const move = (e: KeyboardEvent) => {
    const last = tabs.length - 1;
    const to = { ArrowRight: at === last ? 0 : at + 1, ArrowLeft: at === 0 ? last : at - 1, Home: 0, End: last }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    setAt(to);
    buttons.current[to]?.focus();
  };

  const { id, content } = tabs[at];
  return (
    <div className="modal-backdrop">
      <div className="modal settings" role="dialog" aria-modal="true" aria-labelledby="settings-title" tabIndex={-1} ref={dialog}>
        <header>
          <h2 id="settings-title">Ajustes</h2>
          <button type="button" aria-label="Cerrar" title="Cerrar (Esc)" onClick={onClose}>
            ✕
          </button>
        </header>
        <div className="tabs" role="tablist" aria-label="Ajustes" onKeyDown={move}>
          {tabs.map((t, i) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              id={`settings-tab-${t.id}`}
              aria-selected={i === at}
              aria-controls={i === at ? 'settings-panel' : undefined}
              tabIndex={i === at ? 0 : -1}
              ref={(b) => {
                buttons.current[i] = b;
              }}
              onClick={() => setAt(i)}
            >
              {t.label}
            </button>
          ))}
        </div>
        <div key={id} className="panel" role="tabpanel" id="settings-panel" aria-labelledby={`settings-tab-${id}`}>
          {content ?? <p className="muted">Todavía no hay ajustes aquí.</p>}
        </div>
      </div>
    </div>
  );
}
