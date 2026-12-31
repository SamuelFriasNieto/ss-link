// Interfaz de la sala (ADR 0013): existe sin juego cargado, así que vive en la app y no en una funcionalidad.
// Todo el texto que viene de otros jugadores (nombres, juegos) va como texto, nunca como HTML.
import { newRoomCode, normalizeRoomCode, type RoomClient, type RoomState } from '@ss-link/adapter-network-websocket';
import type { Locale, RoomPeer } from '@ss-link/core';
import type { RoomPerson } from '@ss-link/feature-friend-panel/ui';
import { Person } from '@ss-link/family-pokemon/ui';
import { type ReactNode, useEffect, useState } from 'react';
import { lookup, texts, versionName } from '../texts';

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

function status(s: RoomState, locale: Locale): string {
  const t = texts[locale].room;
  switch (s.s) {
    case 'connecting':
      return t.connecting(s.code);
    case 'reconnecting':
      return t.reconnecting(Math.round(s.retryInMs / 1000));
    case 'refused':
      return lookup(t.refused, s.reason) ?? t.refusedOther(s.reason);
    default:
      return '';
  }
}

/** El código, que se copia al pulsarlo. */
function Code({ code, locale }: { code: string; locale: Locale }) {
  const t = texts[locale].room;
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const t = setTimeout(() => setCopied(false), 1500);
    return () => clearTimeout(t);
  }, [copied]);
  const copy = () =>
    void navigator.clipboard?.writeText(code).then(
      () => setCopied(true),
      () => {},
    );
  return (
    <button type="button" className="room-code" aria-label={copied ? t.copied : t.copyThisCode(code)} title={t.copyCode} onClick={copy}>
      {copied ? (
        t.copied
      ) : (
        <>
          {t.code} <span>{code}</span>
        </>
      )}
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
  locale: Locale;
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
export function RoomPanel({ room, locale, appVersion, store, game, you, friends, form = 'both', chat }: RoomPanelProps) {
  const t = texts[locale].room;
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
    game: p.game && versionName(p.game, locale),
    ...(p.appVersion !== appVersion && { note: t.otherVersion(p.appVersion) }),
  }));
  const compact = people.length + 1 > ROOMY;
  return (
    <>
      <header className="room-head">
        <h2>{t.title}</h2>
        {inside && <Code code={state.code} locale={locale} />}
        {room && !outside && <button onClick={() => room.leave()}>{t.leave}</button>}
      </header>
      <div className="people">
        {you ? you(compact) : inside && <Person locale={locale} name={t.you} where={game ?? t.noGame} compact={compact} />}
        {friends
          ? friends(people, compact)
          : people.map((p) => <Person locale={locale} key={p.id} name={p.name} where={p.game ?? t.noGame} note={p.note} compact={compact} />)}
      </div>
      {!room && <p className="muted">{t.noServer}</p>}
      {room && outside && form && (
        <div key={form} className={`room-form ${form}`}>
          <label className="room-name">
            {t.yourName}
            <input autoFocus={form !== 'both' && !(form === 'join' && name)} value={name} onChange={(e) => setName(e.target.value)} />
          </label>
          {form !== 'join' && (
            <button className="primary" onClick={() => enter(newRoomCode())}>
              {t.create}
            </button>
          )}
          {form !== 'create' && (
            <>
              <label>
                {t.roomCode}
                <input autoFocus={form === 'join' && !!name} value={code} maxLength={9} onChange={(e) => setCode(e.target.value)} />
              </label>
              <button className={form === 'join' ? 'primary' : undefined} onClick={() => enter(code)}>
                {t.join}
              </button>
            </>
          )}
        </div>
      )}
      {status(state, locale) && <p className={state.s === 'refused' ? 'error' : 'muted'}>{status(state, locale)}</p>}
      {error && <p className="error">{error}</p>}
      {inside && !peers.length && <p className="muted">{t.nobody}</p>}
      {chat}
    </>
  );
}
