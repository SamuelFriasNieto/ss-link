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

  const cap = msg?.cap;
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
      {cap && (
        <>
          <label>
            <span>Tope de nivel</span>
            <select value={cap.offset === null ? 'off' : 'leader'} onChange={(e) => channel.post({ t: 'cap', offset: e.target.value === 'off' ? null : 0 })}>
              <option value="off">Apagado</option>
              <option value="leader">Siguiente líder</option>
            </select>
          </label>
          {cap.offset !== null && (
            <label>
              <span>Desfase</span>
              <select value={cap.offset} onChange={(e) => channel.post({ t: 'cap', offset: Number(e.target.value) })}>
                {Array.from({ length: 101 }, (_, i) => i - 50).map((n) => (
                  <option key={n} value={n}>{n > 0 ? '+' : ''}{n}</option>
                ))}
              </select>
            </label>
          )}
          <p>Siguiente líder: {cap.leader}, Nv. {cap.level} · {cap.limit === null ? 'Sin tope' : `Tu tope: Nv. ${cap.limit}`}</p>
          <p className="muted">Al llegar al tope, tus Pokémon dejan de ganar experiencia en combate. El tope se ajusta con tus medallas y solo se aplica a tu juego.</p>
        </>
      )}
    </div>
  );
}
