import type { UiChannel } from '@ss-link/core';
import { useEffect, useState } from 'react';
import type { InstantTextMsg, InstantTextRequest } from '../messages';

/** Que los mensajes del juego salgan enteros. Va en Ajustes → Partida. */
export function InstantText({ channel }: { channel: UiChannel<InstantTextMsg | InstantTextRequest> }) {
  const [msg, setMsg] = useState<InstantTextMsg | null>(null);
  useEffect(() => {
    const sub = channel.on((m) => {
      if ('reason' in m) setMsg(m);
    });
    channel.post({ t: 'get' });
    return () => sub.dispose();
  }, [channel]);

  return (
    <section>
      <h3>Textos</h3>
      <label>
        <input type="checkbox" checked={msg?.on ?? false} disabled={!msg || msg.reason !== null} onChange={(e) => channel.post({ t: 'set', on: e.target.checked })} />
        Texto instantáneo
      </label>
      {msg?.reason && <p>{msg.reason}.</p>}
      <p className="muted">Los mensajes del juego salen enteros, sin escribirse letra a letra, también en los combates. Se siguen pasando con el botón.</p>
    </section>
  );
}
