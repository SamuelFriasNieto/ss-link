// La ventana Ajustes: las secciones a la izquierda, y lo que haya en la elegida. Es de la app: se abre también sin juego.
import type { Locale } from '@ss-link/core';
import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { texts } from '../texts';

/** Cómo se llama la tecla que la cierra. */
const ESC: Record<Locale, string> = { es: 'Esc', en: 'Esc', 'pt-BR': 'Esc', fr: 'Échap' };

export interface SettingsTab {
  id: string;
  label: string;
  /** Null: la sección aún no tiene nada. */
  content: ReactNode;
  /** Abajo, separada de las demás. */
  apart?: boolean;
}

export function SettingsWindow({
  tabs,
  locale,
  start,
  onClose,
}: {
  tabs: readonly SettingsTab[];
  locale: Locale;
  /** En cuál se abre; si no, en la primera. */ start?: string;
  onClose(): void;
}) {
  const t = texts[locale].settings;
  const [at, setAt] = useState(() =>
    Math.max(
      0,
      tabs.findIndex((t) => t.id === start),
    ),
  );
  const dialog = useRef<HTMLDivElement>(null);
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);
  const close = useRef(onClose);
  close.current = onClose;

  useEffect(() => dialog.current?.focus(), []);

  useEffect(() => {
    // Sin captura: una sección que use Esc para algo suyo (cancelar una tecla) lo coge antes y lo para.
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
    const to = { ArrowDown: at === last ? 0 : at + 1, ArrowUp: at === 0 ? last : at - 1, Home: 0, End: last }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    setAt(to);
    buttons.current[to]?.focus();
  };

  const { id, label, content } = tabs[at];
  return (
    <div className="modal-backdrop">
      <div className="modal settings" role="dialog" aria-modal="true" aria-labelledby="settings-title" tabIndex={-1} ref={dialog}>
        <nav>
          <h2 id="settings-title">{t.title}</h2>
          <div className="tabs" role="tablist" aria-orientation="vertical" aria-label={t.title} onKeyDown={move}>
            {tabs.map((tab, i) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                id={`settings-tab-${tab.id}`}
                className={tab.apart ? 'apart' : undefined}
                aria-selected={i === at}
                aria-controls={i === at ? 'settings-panel' : undefined}
                tabIndex={i === at ? 0 : -1}
                ref={(b) => {
                  buttons.current[i] = b;
                }}
                onClick={() => setAt(i)}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </nav>
        <header>
          <strong aria-hidden="true">{label}</strong>
          <button type="button" title={ESC[locale]} onClick={onClose}>
            {t.close}
          </button>
        </header>
        <div key={id} className="panel" role="tabpanel" id="settings-panel" aria-labelledby={`settings-tab-${id}`}>
          {content ?? <p className="muted">{t.empty}</p>}
        </div>
      </div>
    </div>
  );
}
