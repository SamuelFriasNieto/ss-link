// Interfaz del chat de la sala (ADR 0019). Todo el texto que viene de otros jugadores (nombres, mensajes) va como
// texto, nunca como HTML.
import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { CHAT_EMOJIS } from './emojis';
import { CHAT_MAX_CHARS, type ChatLine, type RoomChat } from './room-chat';

export type ChatView = Pick<RoomChat, 'lines' | 'status' | 'onChange' | 'send'>;

const two = (n: number) => String(n).padStart(2, '0');
const hhmm = (d: Date) => `${two(d.getHours())}:${two(d.getMinutes())}`;

function Line({ line }: { line: ChatLine }) {
  const time = <span className="chat-time">{hhmm(line.at)}</span>;
  if (line.kind !== 'msg') {
    return (
      <li className="chat-notice">
        {time}
        {` · ${line.name} ${line.kind === 'joined' ? 'ha entrado' : 'ha salido'}`}
      </li>
    );
  }
  return (
    <li className={line.mine ? 'chat-mine' : undefined}>
      {time}
      <span className="chat-name">{line.name}</span>
      {`: ${line.text}`}
      {line.failed && <span className="chat-failed"> (no enviado)</span>}
    </li>
  );
}

export function ChatPanel({ chat }: { chat: ChatView }) {
  const [, setTick] = useState(0);
  const [draft, setDraft] = useState('');
  const [picking, setPicking] = useState(false);
  const list = useRef<HTMLOListElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const atBottom = useRef(true);

  useEffect(() => {
    const sub = chat.onChange(() => setTick((t) => t + 1));
    return () => sub.dispose();
  }, [chat]);

  // Baja sola al llegar algo, salvo si se está leyendo más arriba.
  useEffect(() => {
    const el = list.current;
    if (el && atBottom.current) el.scrollTop = el.scrollHeight;
  });

  if (chat.status === 'off') return null;
  const live = chat.status === 'live';

  const send = () => {
    if (chat.send(draft)) setDraft('');
  };
  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      send();
    }
  };
  const insert = (emoji: string) => {
    const el = field.current;
    const start = el?.selectionStart ?? draft.length;
    const end = el?.selectionEnd ?? draft.length;
    setDraft(draft.slice(0, start) + emoji + draft.slice(end));
    setPicking(false);
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(start + emoji.length, start + emoji.length);
    });
  };

  return (
    <section className="chat">
      <h2>Chat</h2>
      <ol
        className="chat-lines"
        ref={list}
        onScroll={(e) => {
          const el = e.currentTarget;
          atBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 8;
        }}
      >
        {chat.lines.length ? chat.lines.map((l) => <Line key={l.id} line={l} />) : null}
      </ol>
      {!chat.lines.length && <p className="muted">Aún no hay mensajes.</p>}
      <div className="chat-form">
        <input
          ref={field}
          aria-label="Mensaje"
          placeholder={live ? 'Escribe un mensaje…' : 'Reconectando…'}
          value={draft}
          maxLength={CHAT_MAX_CHARS}
          disabled={!live}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={onKey}
        />
        <button aria-label="Emoticonos" title="Emoticonos" aria-expanded={picking} onClick={() => setPicking(!picking)}>
          🙂
        </button>
        <button onClick={send} disabled={!live}>
          Enviar
        </button>
      </div>
      {picking && (
        <div
          className="chat-emojis"
          role="group"
          aria-label="Emoticonos"
          onKeyDown={(e) => e.key === 'Escape' && setPicking(false)}
        >
          {CHAT_EMOJIS.map((e) => (
            <button key={e} aria-label={e} onClick={() => insert(e)}>
              {e}
            </button>
          ))}
        </div>
      )}
    </section>
  );
}
