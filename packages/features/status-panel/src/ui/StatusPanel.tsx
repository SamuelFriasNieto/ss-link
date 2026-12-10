import type { UiChannel } from '@ss-link/core';
import { speciesName } from '@ss-link/family-pokemon';
import { useEffect, useState } from 'react';
import type { StatusMsg } from '../messages';

/** Interfaz del panel de estado. Todo el texto va como texto: los motes nunca se interpretan como HTML. */
export function StatusPanel({ channel }: { channel: UiChannel<StatusMsg> }) {
  const [msg, setMsg] = useState<StatusMsg | null>(null);
  useEffect(() => {
    const sub = channel.on(setMsg);
    return () => sub.dispose();
  }, [channel]);

  if (!msg) return <p className="muted">Esperando datos del juego…</p>;
  const { position, party } = msg;
  return (
    <>
      <h2>Estado</h2>
      <p className="mono">{'reason' in position ? position.reason : `Mapa ${position.mapId} · X ${position.x} · Y ${position.y}`}</p>
      {'reason' in party ? (
        <p className="muted">{party.reason}</p>
      ) : (
        <>
          <ul>
            {party.mons.map((m, i) => (
              <li key={`${m.pid}-${i}`}>{`${m.nickname} (${speciesName(m.species)}) Nv. ${m.level} — PS ${m.hp}/${m.maxHp}`}</li>
            ))}
          </ul>
          {party.source === 'scan' && <p className="muted">equipo encontrado automáticamente</p>}
        </>
      )}
    </>
  );
}
