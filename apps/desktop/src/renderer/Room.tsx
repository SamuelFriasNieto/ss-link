// Interfaz de la sala (ADR 0013): existe sin juego cargado, así que vive en la app y no en una funcionalidad.
// Todo el texto que viene de otros jugadores (nombres, juegos) va como texto, nunca como HTML.
import { newRoomCode, normalizeRoomCode, type RoomClient, type RoomState } from '@ss-link/adapter-network-websocket';
import type { RoomPeer } from '@ss-link/core';
import { useEffect, useState } from 'react';

export type RoomView = Pick<RoomClient, 'state' | 'peers' | 'onState' | 'onPeers' | 'join' | 'leave'>;
type Store = { getItem(key: string): string | null; setItem(key: string, value: string): void };

const NAME_KEY = 'ss-link.name';
const ROOM_KEY = 'ss-link.room';

/** Entra en una sala y recuerda el nombre y el código para la próxima vez. Falla si alguno no vale. */
export function enterRoom(room: Pick<RoomView, 'join'>, store: Store, code: string, name: string): void {
  room.join(code, name);
  store.setItem(NAME_KEY, name.trim());
  store.setItem(ROOM_KEY, normalizeRoomCode(code));
}

const REFUSED: Record<string, string> = {
  'client-too-old': 'Tu versión de ss-link es demasiado antigua para el servidor de salas: actualiza la app.',
  'server-too-old': 'El servidor de salas es más antiguo que tu app: hay que actualizarlo.',
  'room-full': 'La sala está llena (caben 8 jugadores).',
  'bad-code': 'El código de sala no es válido.',
  'bad-name': 'El servidor no acepta ese nombre.',
  'bad-message': 'El servidor no ha entendido a la app (¿versiones distintas?).',
};
const refusedText = (reason: string) => REFUSED[reason] ?? `El servidor de salas no te deja entrar (${reason}).`;

function status(s: RoomState): string {
  switch (s.s) {
    case 'connecting':
      return `Conectando a la sala ${s.code}…`;
    case 'reconnecting':
      return `Se ha perdido la conexión. Reintentando en ${Math.round(s.retryInMs / 1000)} s…`;
    case 'refused':
      return refusedText(s.reason);
    default:
      return '';
  }
}

function PeerItem({ peer, appVersion }: { peer: RoomPeer; appVersion: string }) {
  const game = peer.game ? peer.game.label : 'sin juego';
  const other = peer.appVersion !== appVersion ? ` · otra versión de la app (${peer.appVersion})` : '';
  return <li>{`${peer.name} — ${game}${other}`}</li>;
}

export function RoomPanel({ room, appVersion, store }: { room: RoomView | null; appVersion: string; store: Store }) {
  const [state, setState] = useState<RoomState>(room?.state ?? { s: 'out' });
  const [peers, setPeers] = useState<RoomPeer[]>(room?.peers ?? []);
  const [name, setName] = useState(() => store.getItem(NAME_KEY) ?? '');
  const [code, setCode] = useState(() => store.getItem(ROOM_KEY) ?? '');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!room) return;
    const subs = [room.onState(setState), room.onPeers(setPeers)];
    // Lo que cambie entre el primer dibujo y la suscripción no llega por onState: se vuelve a leer.
    setState(room.state);
    setPeers(room.peers);
    return () => subs.forEach((s) => s.dispose());
  }, [room]);

  if (!room) {
    return (
      <>
        <h2>Sala</h2>
        <p className="muted">Servidor de salas sin configurar: la app funciona igual, pero sin jugar con amigos.</p>
      </>
    );
  }

  const enter = (target: string) => {
    setError(null);
    try {
      enterRoom(room, store, target, name);
      setCode(normalizeRoomCode(target));
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const outside = state.s === 'out' || state.s === 'refused';
  return (
    <>
      <h2>Sala</h2>
      {outside ? (
        <div className="room-form">
          <label>
            Tu nombre
            <input value={name} onChange={(e) => setName(e.target.value)} />
          </label>
          <button className="primary" onClick={() => enter(newRoomCode())}>Crear sala</button>
          <label>
            Código de sala
            <input value={code} maxLength={9} onChange={(e) => setCode(e.target.value)} />
          </label>
          <button onClick={() => enter(code)}>Unirse</button>
        </div>
      ) : (
        <p>
          {state.s === 'in' ? (
            <>
              En la sala <code className="room-code">{state.code}</code>{' '}
              <button onClick={() => void navigator.clipboard?.writeText(state.code).catch(() => {})}>Copiar código</button>
            </>
          ) : null}{' '}
          <button onClick={() => room.leave()}>Salir</button>
        </p>
      )}
      {status(state) && <p className={state.s === 'refused' ? 'error' : 'muted'}>{status(state)}</p>}
      {error && <p className="error">{error}</p>}
      {state.s === 'in' &&
        (peers.length ? (
          <ul>
            {peers.map((p) => (
              <PeerItem key={p.id} peer={p} appVersion={appVersion} />
            ))}
          </ul>
        ) : (
          <p className="muted">Aún no hay nadie más. Pásale el código a tu amigo.</p>
        ))}
    </>
  );
}
