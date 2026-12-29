import type { Locale, UiChannel } from '@ss-link/core';
import type { PartyMon } from '@ss-link/family-pokemon';
import { PartyList, Person } from '@ss-link/family-pokemon/ui';
import { useEffect, useState } from 'react';
import type { HealResultMsg, StatusMsg, StatusPanelMessage } from '../messages';
import { texts } from '../texts';
import { HealButton } from './HealButton';

/** El equipo que trae un mensaje del canal, si trae uno: para enseñarlo sin el juego (la portada). */
export function teamIn(m: unknown): PartyMon[] | undefined {
  const party = typeof m === 'object' && m !== null && 'party' in m ? (m as StatusMsg).party : null;
  return party && 'mons' in party ? party.mons : undefined;
}

/** Si, según un mensaje del canal, el jugador está libre en el mapa. Lo dice la cura (ADR 0063): sin ella no se sabe, y es que no. */
export const freeIn = (m: unknown): boolean => typeof m === 'object' && m !== null && 'care' in m && (m.care === null || m.care === 'healthy');

/**
 * Tú, la primera persona de la sala (ADR 0022): tu equipo en miniatura y, si el juego sabe hacerlo, el botón de curarlo
 * (ADR 0063). Al pulsarte sale entero, en la lista común de la familia: al pasar el ratón por un Pokémon (o llegar con el
 * teclado) sale su tarjeta, salvo si es un huevo, y con un clic se queda fija, con lo que aprende por nivel (ADR 0066).
 * Todo el texto va como texto.
 */
export function StatusPanel({ channel, locale, compact }: { channel: UiChannel<StatusPanelMessage>; locale: Locale; compact?: boolean }) {
  const t = texts[locale];
  const [msg, setMsg] = useState<StatusMsg | null>(null);
  const [healed, setHealed] = useState<HealResultMsg | null>(null);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const sub = channel.on((m) => {
      if ('party' in m) setMsg(m);
      else if ('t' in m && m.t === 'heal-result') setHealed(m);
    });
    return () => sub.dispose();
  }, [channel]);

  const party = msg?.party;
  const team = party && 'mons' in party ? party : null;
  return (
    <Person
      locale={locale}
      name={t.you}
      where={!party ? t.waiting : 'reason' in party ? party.reason : undefined}
      mons={team?.mons}
      active={team?.active}
      channel={channel}
      compact={compact}
      action={msg?.care !== undefined && <HealButton locale={locale} care={msg.care} result={healed} onHeal={() => channel.post({ t: 'heal' })} />}
      open={open && !!team}
      onToggle={team ? () => setOpen(!open) : undefined}
    >
      {team && <PartyList locale={locale} mons={team.mons} channel={channel} active={team.active} learnsets={channel} />}
      {team?.source === 'scan' && <p className="muted">{t.foundByScan}</p>}
    </Person>
  );
}
