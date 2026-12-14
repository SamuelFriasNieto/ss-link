// La pestaña Depuración: cómo está la app ahora mismo, y copiarlo para contar un fallo.
import { useState } from 'react';
import type { DebugLine } from './debug-info';

export function DebugTab({ info }: { info: DebugLine[] }) {
  const [done, setDone] = useState('');
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(info.map(([name, value]) => `${name}: ${value}`).join('\n'));
      setDone('Copiado');
    } catch {
      setDone('No se ha podido copiar');
    }
  };
  return (
    <>
      <dl className="debug">
        {info.map(([name, value]) => (
          <div key={name}>
            <dt>{name}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      <div className="actions">
        <span className="muted" role="status">
          {done}
        </span>
        <button type="button" onClick={() => void copy()}>
          Copiar
        </button>
      </div>
    </>
  );
}
