import type { UiChannel } from '@ss-link/core';
import { speciesName } from '@ss-link/family-pokemon';
import { useEffect, useId, useState } from 'react';
import type { StatusMsg } from '../messages';
import { MonSummary } from './MonSummary';

/**
 * Interfaz del panel de estado. Al pasar el ratón por un Pokémon (o llegar con el teclado) enseña su resumen, salvo si
 * es un huevo. Todo el texto va como texto: los motes nunca se interpretan como HTML.
 */
export function StatusPanel({ channel }: { channel: UiChannel<StatusMsg> }) {
  const [msg, setMsg] = useState<StatusMsg | null>(null);
  /** El hueco del equipo cuyo resumen se ve; sigue abierto aunque lleguen mensajes nuevos. */
  const [open, setOpen] = useState<number | null>(null);
  const baseId = useId();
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
          <ul className="party">
            {party.mons.map((m, i) => {
              const shown = open === i && !m.egg;
              const cardId = `${baseId}-mon-${i}`;
              return (
                <li
                  key={`${m.pid}-${i}`}
                  className="party-mon"
                  tabIndex={0}
                  aria-describedby={shown ? cardId : undefined}
                  onMouseEnter={() => setOpen(i)}
                  onMouseLeave={() => setOpen(null)}
                  onFocus={() => setOpen(i)}
                  onBlur={() => setOpen(null)}
                >
                  <span>{`${m.nickname} (${speciesName(m.species)}) Nv. ${m.level} — PS ${m.hp}/${m.maxHp}`}</span>
                  {shown && <MonSummary mon={m} id={cardId} />}
                </li>
              );
            })}
          </ul>
          {party.source === 'scan' && <p className="muted">equipo encontrado automáticamente</p>}
        </>
      )}
    </>
  );
}
