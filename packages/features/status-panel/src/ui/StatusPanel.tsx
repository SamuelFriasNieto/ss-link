import type { UiChannel } from '@ss-link/core';
import { speciesName } from '@ss-link/family-pokemon';
import { PartyList } from '@ss-link/family-pokemon/ui';
import { useEffect, useState } from 'react';
import type { StatusMsg } from '../messages';

/**
 * «Tu equipo». El equipo va en la lista común de la familia: al pasar el ratón por un Pokémon (o
 * llegar con el teclado) enseña su tarjeta, salvo si es un huevo. Todo el texto va como texto.
 */
export function StatusPanel({ channel }: { channel: UiChannel<StatusMsg> }) {
  const [msg, setMsg] = useState<StatusMsg | null>(null);
  useEffect(() => {
    const sub = channel.on(setMsg);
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
          <PartyList
            items={party.mons.map((m, i) => ({
              key: `${m.pid}-${i}`,
              label: `${m.nickname} (${speciesName(m.species)}) Nv. ${m.level} — PS ${m.hp}/${m.maxHp}`,
              card: m.egg ? null : m,
            }))}
          />
          {party.source === 'scan' && <p className="muted">equipo encontrado automáticamente</p>}
        </>
      )}
    </>
  );
}
