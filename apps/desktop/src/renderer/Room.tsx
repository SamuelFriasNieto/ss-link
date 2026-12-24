// Interfaz de la sala (ADR 0013): existe sin juego cargado, así que vive en la app y no en una funcionalidad.
// Todo el texto que viene de otros jugadores (nombres, juegos) va como texto, nunca como HTML.
import { newRoomCode, normalizeRoomCode, type RoomClient, type RoomState } from '@ss-link/adapter-network-websocket';
import type { RoomPeer } from '@ss-link/core';
import type { RoomPerson } from '@ss-link/feature-friend-panel/ui';
import { Person } from '@ss-link/family-pokemon/ui';
import { type ReactNode, useEffect, useState } from 'react';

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

/** El código, que se copia al pulsarlo. */
function Code({ code }: { code: string }) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const t = setTimeout(() => setCopied(false), 1500);
    return () => clearTimeout(t);
  }, [copied]);
  const copy = () => void navigator.clipboard?.writeText(code).then(() => setCopied(true), () => {});
  return (
    <button type="button" className="room-code" aria-label={copied ? 'Copiado' : `Copiar el código ${code}`} title="Copiar el código" onClick={copy}>
      {copied ? 'Copiado' : <>Código <span>{code}</span></>}
    </button>
  );
}

/** Cómo está la sala y quién más hay, al día. */
export function useRoom(room: RoomView | null): { state: RoomState; peers: RoomPeer[] } {
  const [state, setState] = useState<RoomState>(room?.state ?? { s: 'out' });
  const [peers, setPeers] = useState<RoomPeer[]>(room?.peers ?? []);
  useEffect(() => {
    if (!room) return;
    const subs = [room.onState(setState), room.onPeers(setPeers)];
    // Lo que cambie entre el primer dibujo y la suscripción no llega por onState: se vuelve a leer.
    setState(room.state);
    setPeers(room.peers);
    return () => subs.forEach((s) => s.dispose());
  }, [room]);
  return { state, peers };
}

/** Con más personas que estas, contándote, cada una va en una línea: así caben las 8. */
const ROOMY = 4;

export interface RoomPanelProps {
  room: RoomView | null;
  appVersion: string;
  store: Store;
  /** A qué juegas, para tu fila si no la pinta `you`. */
  game?: string | null;
  /** Tú, con tu equipo. Sin esto, dentro de la sala sale solo «Tú». */
  you?(compact: boolean): ReactNode;
  /** Los demás, con lo que sabe tu juego de ellos. Se monta también fuera de la sala: sus diálogos tienen que salir. */
  friends?(people: RoomPerson[], compact: boolean): ReactNode;
  /** Qué se puede hacer fuera de la sala: crear una, entrar con un código, las dos cosas (de fábrica) o, con null, nada. */
  form?: 'both' | 'create' | 'join' | null;
  /** El chat, abajo. */
  chat?: ReactNode;
}

/** La tarjeta de la sala: cada persona una vez, tú la primera, y el chat (ADR 0022). Quién hay lo dice la sala. */
export function RoomPanel({ room, appVersion, store, game, you, friends, form = 'both', chat }: RoomPanelProps) {
  const { state, peers } = useRoom(room);
  const [name, setName] = useState(() => store.getItem(NAME_KEY) ?? '');
  const [code, setCode] = useState(() => store.getItem(ROOM_KEY) ?? '');
  const [error, setError] = useState<string | null>(null);

  const enter = (target: string) => {
    if (!room) return;
    setError(null);
    try {
      enterRoom(room, store, target, name);
      setCode(normalizeRoomCode(target));
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const outside = state.s === 'out' || state.s === 'refused';
  const inside = state.s === 'in';
  const people = (inside ? peers : []).map((p): RoomPerson => ({
    id: p.id,
    name: p.name,
    game: p.game?.label ?? null,
    ...(p.appVersion !== appVersion && { note: `Otra versión de la app (${p.appVersion})` }),
  }));
  const compact = people.length + 1 > ROOMY;
  return (
    <>
      <header className="room-head">
        <h2>Sala</h2>
        {inside && <Code code={state.code} />}
        {room && !outside && <button onClick={() => room.leave()}>Salir</button>}
      </header>
      <div className="people">
        {you ? you(compact) : inside && <Person name="Tú" where={game ?? 'Sin juego'} compact={compact} />}
        {friends ? friends(people, compact) : people.map((p) => <Person key={p.id} name={p.name} where={p.game ?? 'Sin juego'} note={p.note} compact={compact} />)}
      </div>
      {!room && <p className="muted">Servidor de salas sin configurar: la app funciona igual, pero sin jugar con amigos.</p>}
      {room && outside && form && (
        <div key={form} className={`room-form ${form}`}>
          <label className="room-name">
            Tu nombre
            <input autoFocus={form !== 'both' && !(form === 'join' && name)} value={name} onChange={(e) => setName(e.target.value)} />
          </label>
          {form !== 'join' && <button className="primary" onClick={() => enter(newRoomCode())}>Crear sala</button>}
          {form !== 'create' && (
            <>
              <label>
                Código de sala
                <input autoFocus={form === 'join' && !!name} value={code} maxLength={9} onChange={(e) => setCode(e.target.value)} />
              </label>
              <button className={form === 'join' ? 'primary' : undefined} onClick={() => enter(code)}>Unirse</button>
            </>
          )}
        </div>
      )}
      {status(state) && <p className={state.s === 'refused' ? 'error' : 'muted'}>{status(state)}</p>}
      {error && <p className="error">{error}</p>}
      {inside && !peers.length && <p className="muted">Aún no hay nadie más. Pásale el código a tu amigo.</p>}
      {chat}
    </>
  );
}
