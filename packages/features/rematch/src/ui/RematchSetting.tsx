import type { Locale, UiChannel } from '@ss-link/core';
import type { RematchMsg, RematchRequest } from '../messages';
import { texts } from '../texts';
import { useRematch } from './useRematch';

/** Que los entrenadores vencidos pregunten si se vuelve a combatir. Va en Ajustes → Partida. */
export function RematchSetting({ channel, locale }: { channel: UiChannel<RematchMsg | RematchRequest>; locale: Locale }) {
  const t = texts[locale].setting;
  const msg = useRematch(channel);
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
