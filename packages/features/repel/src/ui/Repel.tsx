import type { Locale, UiChannel } from '@ss-link/core';
import type { RepelMode } from '@ss-link/family-pokemon';
import { type Shows, useShows } from '@ss-link/family-pokemon/ui';
import { useEffect, useState } from 'react';
import type { RepelMsg, RepelRequest } from '../messages';
import { texts } from '../texts';

/** En el orden en que se ofrecen. */
const MODES: readonly RepelMode[] = ['off', 'weak', 'all'];

/** El repelente constante: a la vista sin abrir nada, y marcado mientras está puesto, para que nadie lo olvide. */
export function Repel({ channel, locale, shows }: { channel: UiChannel<RepelMsg | RepelRequest>; locale: Locale; shows(what: Shows): void }) {
  const t = texts[locale];
  const [msg, setMsg] = useState<RepelMsg | null>(null);
  useEffect(() => {
    const sub = channel.on((m) => {
      if ('reason' in m) setMsg(m);
    });
    channel.post({ t: 'get' });
    return () => sub.dispose();
  }, [channel]);

  const mode = msg?.mode ?? 'off';
  useShows(shows, msg ? 'some' : 'nothing');
  return (
    <label className={mode === 'off' ? 'repel' : 'repel on'} title={msg?.reason ?? t.help}>
      <span>{t.label}</span>
      <select
        aria-label={t.label}
        value={mode}
        disabled={!msg || msg.reason !== null}
        onChange={(e) => channel.post({ t: 'set', mode: e.target.value as RepelMode })}
      >
        {MODES.map((id) => (
          <option key={id} value={id}>
            {t.modes[id]}
          </option>
        ))}
      </select>
    </label>
  );
}
