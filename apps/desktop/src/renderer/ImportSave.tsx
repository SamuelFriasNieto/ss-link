// La confirmación de importar una partida (ADR 0081): qué se cambia, dónde queda la de antes y a qué más afecta.
import type { Locale } from '@ss-link/core';
import { texts } from '../texts';

export interface ImportSaveProps {
  locale: Locale;
  /** El archivo elegido, sin su carpeta. */
  name: string;
  /** La carpeta donde queda la copia de la partida de antes. */
  backups: string;
  /** El motor ha reconocido la partida; si no, solo se ha mirado que ocupa lo mismo. */
  known: boolean;
  inRoom: boolean;
  hasStates: boolean;
  working: boolean;
  /** Por qué no se ha podido. */
  failed?: string;
  onCancel(): void;
  onConfirm(): void;
}

export function ImportSave(p: ImportSaveProps) {
  const t = texts[p.locale];
  const s = t.saveFile;
  return (
    <div className="modal-backdrop">
      <div
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-label={s.title}
        onKeyDown={(e) => {
          if (e.key === 'Escape' && !p.working) p.onCancel();
        }}
      >
        <strong>{s.title}</strong>
        <p>{s.detail(p.name)}</p>
        <p>
          {s.backup} <code>{p.backups}</code>
        </p>
        {!p.known && <p>{s.unknown}</p>}
        {p.inRoom && <p>{s.inRoom}</p>}
        {p.hasStates && <p>{s.states}</p>}
        {p.failed && <p className="error">{p.failed}</p>}
        <button autoFocus disabled={p.working} onClick={p.onCancel}>
          {t.cancel}
        </button>
        <button className="primary" disabled={p.working} onClick={p.onConfirm}>
          {p.working ? s.working : s.confirm}
        </button>
      </div>
    </div>
  );
}
