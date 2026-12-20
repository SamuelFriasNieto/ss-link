import type { UiChannel } from '@ss-link/core';
import { PartyList } from '@ss-link/family-pokemon/ui';
import { useEffect, useState } from 'react';
import type { StatusMsg, StatusPanelMessage } from '../messages';

/**
 * «Tu equipo»: el sprite, el mote, el nivel y los PS de cada Pokémon, en la lista común de la familia. Al pasar el ratón
 * por uno (o llegar con el teclado) sale su tarjeta, salvo si es un huevo. Todo el texto va como texto.
 */
export function StatusPanel({ channel }: { channel: UiChannel<StatusPanelMessage> }) {
  const [msg, setMsg] = useState<StatusMsg | null>(null);
  useEffect(() => {
    const sub = channel.on((m) => {
      if ('party' in m) setMsg(m);
    });
    return () => sub.dispose();
  }, [channel]);

  const party = msg?.party;
  return (
    <>
      <h2>Tu equipo</h2>
      {!party ? (
        <p className="muted">Esperando datos del juego…</p>
      ) : 'reason' in party ? (
        <p className="muted">{party.reason}</p>
      ) : (
        <>
          <PartyList mons={party.mons} channel={channel} active={party.active} />
          {party.source === 'scan' && <p className="muted">equipo encontrado automáticamente</p>}
        </>
      )}
    </>
  );
}
