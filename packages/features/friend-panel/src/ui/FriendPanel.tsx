import type { UiChannel } from '@ss-link/core';
import { speciesName } from '@ss-link/family-pokemon';
import { PartyList } from '@ss-link/family-pokemon/ui';
import { useEffect, useState } from 'react';
import type { FriendPanelMsg, FriendPanelRequest, FriendView } from '../messages';

/**
 * Un amigo de la sala. Su equipo va en la lista común de la familia, con la tarjeta de cada Pokémon al pasar el ratón.
 * Todo lo que viene de él va como texto: nombres, juegos y motes nunca se interpretan como HTML.
 */
function Friend({ f }: { f: FriendView }) {
  const sameReason = 'reason' in f.position && 'reason' in f.party && f.position.reason === f.party.reason;
  return (
    <div className="friend">
      <p>
        <strong>{f.name}</strong>
        <span className="muted">{` — ${f.game ?? 'sin juego'}`}</span>
      </p>
      {sameReason ? (
        <p className="muted">{(f.party as { reason: string }).reason}</p>
      ) : (
        <>
          <p className="mono">{'reason' in f.position ? f.position.reason : `Mapa ${f.position.mapId} · X ${f.position.x} · Y ${f.position.y}`}</p>
          {'reason' in f.party ? (
            <p className="muted">{f.party.reason}</p>
          ) : f.party.length === 0 ? (
            <p className="muted">Sin Pokémon en el equipo</p>
          ) : (
            <PartyList
              items={f.party.map((m, i) => ({
                key: `${m.pid}-${i}`,
                label: `${m.nickname} (${speciesName(m.species)}) Nv. ${m.level} — PS ${m.hp}/${m.maxHp}`,
                // Sin detalle (un huevo, o un amigo con una versión anterior de la app) no hay tarjeta.
                card: m.details ? { species: m.species, ...m.details } : null,
              }))}
            />
          )}
        </>
      )}
    </div>
  );
}

/** Interfaz del panel de amigos: lo que ve la lógica (motor) de cada jugador de la sala. */
export function FriendPanel({ channel }: { channel: UiChannel<FriendPanelMsg | FriendPanelRequest> }) {
  const [msg, setMsg] = useState<FriendPanelMsg | null>(null);
  useEffect(() => {
    const sub = channel.on((m) => {
      if ('friends' in m) setMsg(m);
    });
    channel.post({ t: 'ready' }); // su primer mensaje puede haber salido antes de montarse
    return () => sub.dispose();
  }, [channel]);
  return (
    <>
      <h2>Amigos</h2>
      {!msg ? (
        <p className="muted">Esperando…</p>
      ) : msg.friends.length === 0 ? (
        <p className="muted">No hay nadie más en la sala (o no estás en ninguna).</p>
      ) : (
        msg.friends.map((f) => <Friend key={f.id} f={f} />)
      )}
    </>
  );
}
