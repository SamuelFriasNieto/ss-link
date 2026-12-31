import type { Locale } from '@ss-link/core';
import { useEffect, useState } from 'react';
import type { SslinkApi } from '../preload/preload';
import { texts } from '../texts';

type Api = Pick<SslinkApi, 'onUpdateReady' | 'openUpdateNews' | 'restartToUpdate'>;

/** Aviso de que hay una versión nueva descargada. No interrumpe: si no se hace nada, se usa al volver a abrir la app. */
export function UpdateBar({ api, locale, inert }: { api: Api; locale: Locale; inert?: boolean }) {
  const t = texts[locale];
  const [version, setVersion] = useState<string | null>(null);
  useEffect(() => api.onUpdateReady(setVersion), [api]);
  if (version === null) return null;
  return (
    // Sin foco al hacer clic: las teclas son del juego, y Enter (Start) volvería a pulsar el último botón.
    <div className="update" role="status" inert={inert} onMouseDown={(e) => e.preventDefault()}>
      <span>{t.update.ready(version)}</span>
      <button onClick={() => void api.openUpdateNews()}>{t.update.news}</button>
      <button onClick={() => setVersion(null)}>{t.notNow}</button>
      <button className="primary" onClick={() => void api.restartToUpdate()}>
        {t.restartNow}
      </button>
    </div>
  );
}
