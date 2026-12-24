// La sala en la columna (ADR 0022): junta en una tarjeta a las personas, con lo que cada funcionalidad sabe de ellas, y el chat.
import type { UiChannel } from '@ss-link/core';
import { ChatPanel, type ChatView } from './Chat';
import { IN_ROOM } from './features';
import { useFocusBack } from './focus-back';
import { RoomPanel, type RoomPanelProps, type RoomView } from './Room';

export interface RoomCardProps {
  room: RoomView | null;
  appVersion: string;
  chat: ChatView | null;
  /** A qué juegas. */
  game: string | null;
  /** El canal de una funcionalidad, o null si no está con este juego. */
  channel(id: string): UiChannel<never> | null;
  /** Lo quitado en Ajustes → Disposición. */
  hidden: readonly string[];
  /** Quitada entera: sigue montada, para que salgan sus diálogos. */
  off: boolean;
  focusGame(): void;
  form?: RoomPanelProps['form'];
}

export function RoomCard({ room, appVersion, chat, game, channel, hidden, off, focusGame, form }: RoomCardProps) {
  const toGame = useFocusBack<HTMLElement>(focusGame);
  const { you, friends, each } = IN_ROOM;
  const [mine, theirs, every] = [channel(you.id), channel(friends.id), channel(each.id)];
  return (
    <section ref={toGame.ref} className={off ? 'room off' : 'room'} onChange={toGame.after(() => {})}>
      <RoomPanel
        room={room}
        appVersion={appVersion}
        store={window.localStorage}
        game={game}
        form={form}
        // Quitado tu equipo, sigue montado: al volver a ponerlo no espera al siguiente mensaje.
        you={mine ? (compact) => <div hidden={hidden.includes(you.id)}><you.Ui channel={mine} compact={compact} /></div> : undefined}
        friends={theirs ? (people, compact) => <friends.Ui channel={theirs} people={people} compact={compact} actions={(p) => every && <each.Ui channel={every} id={p.id} />} /> : undefined}
        chat={chat && !hidden.includes('chat') && <ChatPanel chat={chat} />}
      />
    </section>
  );
}
