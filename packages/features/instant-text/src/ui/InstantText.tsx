import type { Locale, UiChannel } from '@ss-link/core';
import { useEffect, useState } from 'react';
import type { InstantTextMsg, InstantTextRequest } from '../messages';
import { texts } from '../texts';

/** Que los mensajes del juego salgan enteros. Va en Ajustes → Partida. */
export function InstantText({ channel, locale }: { channel: UiChannel<InstantTextMsg | InstantTextRequest>; locale: Locale }) {
  const t = texts[locale];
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
      <h3>{t.title}</h3>
      <label>
        <input
          type="checkbox"
          checked={msg?.on ?? false}
          disabled={!msg || msg.reason !== null}
          onChange={(e) => channel.post({ t: 'set', on: e.target.checked })}
        />
        {t.label}
      </label>
      {msg?.reason && <p>{msg.reason}.</p>}
      <p className="muted">{t.help}</p>
    </section>
  );
}
