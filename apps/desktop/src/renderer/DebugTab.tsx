// Ajustes → Diagnóstico: cómo está la app ahora mismo, y copiarlo para contar un fallo.
import { COLON, type Locale } from '@ss-link/core';
import { useState } from 'react';
import { texts } from '../texts';
import type { DebugLine } from './debug-info';

export function DebugTab({ info, locale, onReport }: { info: DebugLine[]; locale: Locale; onReport(): void }) {
  const t = texts[locale].debug;
  const [done, setDone] = useState('');
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(info.map(([name, value]) => name + COLON[locale] + value).join('\n'));
      setDone(t.copied);
    } catch {
      setDone(t.copyFailed);
    }
  };
  return (
    <>
      <p className="muted">{t.usage}</p>
      <p className="muted">{t.hint}</p>
      <div className="actions">
        <span className="muted" role="status">
          {done}
        </span>
        <button type="button" onClick={() => void copy()}>
          {t.copy}
        </button>
        <button type="button" onClick={onReport}>
          {t.report}
        </button>
      </div>
      <dl className="debug">
        {info.map(([name, value]) => (
          <div key={name}>
            <dt>{name}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
    </>
  );
}
