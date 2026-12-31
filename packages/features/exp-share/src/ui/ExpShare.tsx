import type { Locale, UiChannel } from '@ss-link/core';
import { useEffect, useState } from 'react';
import { type ExpShareMsg, type ExpShareRequest, PERCENTS } from '../messages';
import { texts } from '../texts';

/** Qué parte de la experiencia ganan los que no combaten. Va en Ajustes → Partida. */
export function ExpShare({ channel, locale }: { channel: UiChannel<ExpShareMsg | ExpShareRequest>; locale: Locale }) {
  const t = texts[locale];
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
    <section className="exp-share">
      <h3>{t.title}</h3>
      <label>
        <span>{t.share}</span>
        <select value={msg?.percent ?? 0} disabled={!msg || msg.reason !== null} onChange={(e) => channel.post({ t: 'set', percent: Number(e.target.value) })}>
          {PERCENTS.map((p) => (
            <option key={p} value={p}>
              {p === 0 ? t.off : t.percent(p)}
            </option>
          ))}
        </select>
      </label>
      {msg?.reason && <p>{msg.reason.replace(/\.$/, '')}.</p>}
      <p className="muted">{t.help}</p>
      {cap && (
        <>
          <label>
            <input type="checkbox" checked={cap.offset !== null} onChange={() => channel.post({ t: 'cap', offset: cap.offset === null ? 0 : null })} />
            {t.cap.label}
          </label>
          {cap.offset !== null && (
            <label>
              <span>{t.cap.offset}</span>
              <select value={cap.offset} onChange={(e) => channel.post({ t: 'cap', offset: Number(e.target.value) })}>
                {Array.from({ length: 101 }, (_, i) => i - 50).map((n) => (
                  <option key={n} value={n}>
                    {n > 0 ? '+' : ''}
                    {n}
                  </option>
                ))}
              </select>
            </label>
          )}
          <p>{t.cap.next(cap.leader, cap.level, cap.limit)}</p>
          <p className="muted">{t.cap.help}</p>
        </>
      )}
    </section>
  );
}
