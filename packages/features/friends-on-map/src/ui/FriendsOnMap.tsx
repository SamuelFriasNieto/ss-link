import type { UiChannel } from '@ss-link/core';
import { useEffect, useRef, useState } from 'react';
import type { FriendsOnMapMsg, FriendsOnMapRequest } from '../messages';

const STORAGE_KEY = 'friends-on-map.enabled';

/** Encendido de fábrica. Sin almacenamiento (o si falla), también. */
function loadEnabled(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY) !== 'no';
  } catch {
    return true;
  }
}

function saveEnabled(on: boolean): void {
  try {
    localStorage.setItem(STORAGE_KEY, on ? 'si' : 'no');
  } catch {
    // Sin almacenamiento, vale para esta vez.
  }
}

const names = new Intl.ListFormat('es', { type: 'conjunction' });

function status({ seen, reason }: FriendsOnMapMsg): string {
  if (reason !== null) return `${reason}: no puedes ver a los demás.`;
  return seen.length > 0 ? `Ves a ${names.format(seen)}.` : 'Ahora no ves a ningún amigo.';
}

/** El interruptor de los amigos en el mapa, y a quién se ve ahora. Va dentro de la sección de la sala: sin título propio. */
export function FriendsOnMap({ channel }: { channel: UiChannel<FriendsOnMapMsg | FriendsOnMapRequest> }) {
  const [enabled, setEnabled] = useState(loadEnabled);
  const [msg, setMsg] = useState<FriendsOnMapMsg | null>(null);
  const byMouse = useRef(false);

  useEffect(() => {
    const sub = channel.on((m) => {
      if ('seen' in m) setMsg(m);
    });
    return () => sub.dispose();
  }, [channel]);
  useEffect(() => channel.post({ enabled }), [channel, enabled]); // también al montarse: la lógica contesta con su estado

  return (
    <>
      <label onPointerDown={() => (byMouse.current = true)} onKeyDown={() => (byMouse.current = false)}>
        <input
          type="checkbox"
          checked={enabled}
          onChange={(e) => {
            setEnabled(e.target.checked);
            saveEnabled(e.target.checked);
            // Con el foco en la casilla, el teclado no llega al juego. Quien ha venido con el tabulador se queda donde está.
            if (byMouse.current) e.target.blur();
            byMouse.current = false;
          }}
        />{' '}
        Ver a mis amigos en el juego
      </label>
      {enabled && msg && <p className="muted">{status(msg)}</p>}
    </>
  );
}
