import type { UiChannel } from '@ss-link/core';
import type { RepelMode } from '@ss-link/family-pokemon';
import { type Shows, useShows } from '@ss-link/family-pokemon/ui';
import { useEffect, useState } from 'react';
import type { RepelMsg, RepelRequest } from '../messages';

const MODES: [RepelMode, string][] = [
  ['off', 'No'],
  ['weak', 'Débiles'],
  ['all', 'Todos'],
];
const HELP = 'Repelente constante\nDébiles: evita a los salvajes de nivel inferior al primero de tu equipo\nTodos: al andar no sale ningún salvaje';

/** El repelente constante: a la vista sin abrir nada, y marcado mientras está puesto, para que nadie lo olvide. */
export function Repel({ channel, shows }: { channel: UiChannel<RepelMsg | RepelRequest>; shows(what: Shows): void }) {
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
    <label className={mode === 'off' ? 'repel' : 'repel on'} title={msg?.reason ?? HELP}>
      <span>Repelente</span>
      <select aria-label="Repelente" value={mode} disabled={!msg || msg.reason !== null} onChange={(e) => channel.post({ t: 'set', mode: e.target.value as RepelMode })}>
        {MODES.map(([id, label]) => (
          <option key={id} value={id}>
            {label}
          </option>
        ))}
      </select>
    </label>
  );
}
