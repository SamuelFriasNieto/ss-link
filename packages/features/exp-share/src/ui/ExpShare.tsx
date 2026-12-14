import type { UiChannel } from '@ss-link/core';
import { useEffect, useState } from 'react';
import { type ExpShareMsg, type ExpShareRequest, PERCENTS } from '../messages';

/** Qué parte de la experiencia ganan los que no combaten. Va en la pestaña Juego de Ajustes. */
export function ExpShare({ channel }: { channel: UiChannel<ExpShareMsg | ExpShareRequest> }) {
  const [msg, setMsg] = useState<ExpShareMsg | null>(null);
  useEffect(() => {
    const sub = channel.on((m) => {
      if ('reason' in m) setMsg(m);
    });
    channel.post({ t: 'get' });
    return () => sub.dispose();
  }, [channel]);

  return (
    <div className="exp-share">
      <label>
        <span>Experiencia para el resto del equipo</span>
        <select value={msg?.percent ?? 0} disabled={!msg || msg.reason !== null} onChange={(e) => channel.post({ t: 'set', percent: Number(e.target.value) })}>
          {PERCENTS.map((p) => (
            <option key={p} value={p}>
              {p === 0 ? 'Apagado' : `${p} %`}
            </option>
          ))}
        </select>
      </label>
      {msg?.reason && <p>{msg.reason}.</p>}
      <p className="muted">
        Los Pokémon que no combaten ganan esta parte de la experiencia de los que sí, también en los combates en pareja. Los que combaten no pierden nada. Los puntos de esfuerzo van enteros, y con
        esto encendido el objeto Repartir Experiencia no hace nada más.
      </p>
    </div>
  );
}
