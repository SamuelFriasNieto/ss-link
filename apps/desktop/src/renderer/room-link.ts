// Une la sala (que lleva la ventana, ADR 0013) con el proceso del motor de la ROM cargada: el motor sabe quién hay
// y recibe los mensajes de su canal; lo que quiere enviar sale por la sala; y la sala sabe a qué se está jugando.
import type { RoomClient } from '@ss-link/adapter-network-websocket';
import type { Disposable, Locale, RoomPeer } from '@ss-link/core';
import type { FromEngine, FromWindow } from '../engine/protocol';
import { versionName } from '../texts';

export type RoomLike = Pick<RoomClient, 'peers' | 'onPeers' | 'onMessage' | 'send' | 'setGame'>;

type Of<T extends FromEngine['t']> = Extract<FromEngine, { t: T }>;
export interface EngineLike {
  send(m: FromWindow): void;
  on<T extends FromEngine['t']>(t: T, cb: (m: Of<T>) => void): Disposable;
}

/** Los canales `app.*` de la sala son de la app, no de una funcionalidad (ADR 0019): ni llegan al motor ni salen de él. */
export const isAppChannel = (ch: string) => ch.startsWith('app.');

export function linkRoomToEngine(room: RoomLike, engine: EngineLike): Disposable {
  /** El de este motor, que se sabe cuando arranca: en él enseña a qué juega cada amigo (ADR 0075). */
  let locale: Locale | null = null;
  const named = (peers: RoomPeer[]) =>
    peers.map((p) => (p.game && locale ? { ...p, game: { ...p.game, label: versionName(p.game, locale) } } : p));
  const subs = [
    engine.on('session', (m) => {
      locale = m.locale;
      room.setGame(m.hello);
      engine.send({ t: 'room', peers: named(room.peers) });
    }),
    engine.on('stopped', () => room.setGame(null)),
    engine.on('net-send', (m) => void (isAppChannel(m.ch) || room.send(m.to, m.ch, m.msg))),
    room.onPeers((peers) => engine.send({ t: 'room', peers: named(peers) })),
    room.onMessage((from, ch, msg) => void (isAppChannel(ch) || engine.send({ t: 'net', from, ch, msg }))),
  ];
  return {
    dispose: () => {
      subs.forEach((s) => s.dispose());
      room.setGame(null); // ese motor ya no juega
    },
  };
}
