import type { UiChannel } from '@ss-link/core';
import type { RepelMode } from '@ss-link/family-pokemon';
import { type StripSlot, useShows } from '@ss-link/family-pokemon/ui';
import { useEffect, useState } from 'react';
import type { RepelMsg, RepelRequest } from '../messages';

const MODES: [RepelMode, string][] = [
  ['off', 'No'],
  ['weak', 'Débiles'],
  ['all', 'Todos'],
];
const HELP = 'Repelente constante\nDébiles: evita a los salvajes de nivel inferior al primero de tu equipo\nTodos: al andar no sale ningún salvaje';

/** El repelente constante: se elige en la tarjeta y, mientras está puesto, se ve en la tira sin abrir nada: nadie debe olvidarlo. */
export function Repel({ channel, slot }: { channel: UiChannel<RepelMsg | RepelRequest>; slot: StripSlot }) {
  const [msg, setMsg] = useState<RepelMsg | null>(null);
  useEffect(() => {
    const sub = channel.on((m) => {
      if ('reason' in m) setMsg(m);
    });
    channel.post({ t: 'get' });
    return () => sub.dispose();
  }, [channel]);

  const mode = msg?.mode ?? 'off';
  useShows(slot, msg ? 'some' : 'nothing');
  // Un pulverizador, como el objeto del juego.
  const icon = (
    <svg className="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M8 11h8v8a2 2 0 0 1-2 2h-4a2 2 0 0 1-2-2zM10 11V7h4v4M10 7V4h4v3M8 15h8M18 4h.01M21 2.5h.01M21 5.5h.01" />
    </svg>
  );
  return (
    <>
      {mode !== 'off' && (
        <button type="button" className="strip-repel" title={HELP} onClick={() => slot.open(true)}>
          {icon}
          {`Repelente: ${MODES.find(([id]) => id === mode)![1].toLowerCase()}`}
        </button>
      )}
      {slot.card?.(
        <label className="repel" title={msg?.reason ?? HELP}>
          {icon}
          <span>Repelente constante</span>
          <select aria-label="Repelente" value={mode} disabled={!msg || msg.reason !== null} onChange={(e) => channel.post({ t: 'set', mode: e.target.value as RepelMode })}>
            {MODES.map(([id, label]) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
          </select>
        </label>,
      )}
    </>
  );
}
