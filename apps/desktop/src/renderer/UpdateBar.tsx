import { useEffect, useState } from 'react';
import type { SslinkApi } from '../preload/preload';

type Api = Pick<SslinkApi, 'onUpdateReady' | 'openUpdateNews' | 'restartToUpdate'>;

/** Aviso de que hay una versión nueva descargada. No interrumpe: si no se hace nada, se usa al volver a abrir la app. */
export function UpdateBar({ api, inert }: { api: Api; inert?: boolean }) {
  const [version, setVersion] = useState<string | null>(null);
  useEffect(() => api.onUpdateReady(setVersion), [api]);
  if (version === null) return null;
  return (
    // Sin foco al hacer clic: las teclas son del juego, y Enter (Start) volvería a pulsar el último botón.
    <div className="update" role="status" inert={inert} onMouseDown={(e) => e.preventDefault()}>
      <span>La versión {version} está lista. Se usará la próxima vez que abras la app.</span>
      <button onClick={() => void api.openUpdateNews()}>Novedades</button>
      <button onClick={() => setVersion(null)}>Ahora no</button>
      <button className="primary" onClick={() => void api.restartToUpdate()}>Reiniciar ahora</button>
    </div>
  );
}
