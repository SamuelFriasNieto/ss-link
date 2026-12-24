import type { UiChannel } from '@ss-link/core';
import { PartyList } from '@ss-link/family-pokemon/ui';
import { useEffect, useState } from 'react';
import type { HealResultMsg, StatusMsg, StatusPanelMessage } from '../messages';
import { HealButton } from './HealButton';

/**
 * «Tu equipo»: el sprite, el mote, el nivel y los PS de cada Pokémon, en la lista común de la familia. Al pasar el ratón
 * por uno (o llegar con el teclado) sale su tarjeta, salvo si es un huevo, y con un clic se queda fija, con lo que aprende por
 * nivel (ADR 0066). Todo el texto va como texto. Junto al título, si
 * el juego sabe hacerlo, el botón de curar el equipo (ADR 0063).
 */
export function StatusPanel({ channel }: { channel: UiChannel<StatusPanelMessage> }) {
  const [msg, setMsg] = useState<StatusMsg | null>(null);
  const [healed, setHealed] = useState<HealResultMsg | null>(null);
  useEffect(() => {
    const sub = channel.on((m) => {
      if ('party' in m) setMsg(m);
      else if ('t' in m && m.t === 'heal-result') setHealed(m);
    });
    return () => sub.dispose();
  }, [channel]);

  const party = msg?.party;
  return (
    <>
      <header className="status-head">
        <h2>Tu equipo</h2>
        {msg?.care !== undefined && <HealButton care={msg.care} result={healed} onHeal={() => channel.post({ t: 'heal' })} />}
      </header>
      {!party ? (
        <p className="muted">Esperando datos del juego…</p>
      ) : 'reason' in party ? (
        <p className="muted">{party.reason}</p>
      ) : (
        <>
          <PartyList mons={party.mons} channel={channel} active={party.active} learnsets={channel} />
          {party.source === 'scan' && <p className="muted">equipo encontrado automáticamente</p>}
        </>
      )}
    </>
  );
}
