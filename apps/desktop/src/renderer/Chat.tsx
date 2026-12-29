// Interfaz del chat de la sala (ADR 0019). Todo el texto que viene de otros jugadores (nombres, mensajes) va como
// texto, nunca como HTML.
import type { Locale } from '@ss-link/core';
import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { texts } from '../texts';
import { CHAT_EMOJIS } from './emojis';
import { CHAT_MAX_CHARS, fitChatText, type ChatLine, type RoomChat } from './room-chat';

export type ChatView = Pick<RoomChat, 'lines' | 'status' | 'onChange' | 'send'>;

/** A partir de cuántos caracteres se enseña el contador. */
const COUNT_FROM = CHAT_MAX_CHARS - 50;
const chars = (s: string) => Array.from(s).length;
const two = (n: number) => String(n).padStart(2, '0');
const hhmm = (d: Date) => `${two(d.getHours())}:${two(d.getMinutes())}`;

function Line({ line, locale }: { line: ChatLine; locale: Locale }) {
  const t = texts[locale].chat;
  const time = <span className="chat-time">{hhmm(line.at)}</span>;
  if (line.kind !== 'msg') {
    return (
      <li className="chat-notice">
        {time}
        {` · ${t[line.kind](line.name)}`}
      </li>
    );
  }
  return (
    <li className={line.mine ? 'chat-mine' : undefined}>
      {time}
      <span className="chat-name">{line.mine ? t.you : line.name}</span>
      {`: ${line.text}`}
      {line.failed && <span className="chat-failed"> {t.notSent}</span>}
    </li>
  );
}

/** El chat, en la tarjeta de la sala: los mensajes se quedan con el sitio que sobre y el campo está siempre a la vista. */
export function ChatPanel({ chat, locale }: { chat: ChatView; locale: Locale }) {
  const t = texts[locale].chat;
  const [, setTick] = useState(0);
  const [draft, setDraft] = useState('');
  const [picking, setPicking] = useState(false);
  const [tooFast, setTooFast] = useState(false);
  const list = useRef<HTMLOListElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const atBottom = useRef(true);

  useEffect(() => {
    const sub = chat.onChange(() => setTick((n) => n + 1));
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
    const r = chat.send(draft);
    setTooFast(r === 'too-fast');
    if (r === 'ok') setDraft('');
  };
  const edit = (value: string) => setDraft(fitChatText(value));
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
    const next = draft.slice(0, start) + emoji + draft.slice(end);
    setPicking(false);
    if (chars(next) > CHAT_MAX_CHARS) return; // no cabe: el borrador se queda como estaba
    setDraft(next);
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(start + emoji.length, start + emoji.length);
    });
  };

  return (
    <div className="chat" role="region" aria-label={t.title}>
      <ol
        className="chat-lines"
        ref={list}
        onScroll={(e) => {
          const el = e.currentTarget;
          atBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 8;
        }}
      >
        {chat.lines.length ? chat.lines.map((l) => <Line key={l.id} line={l} locale={locale} />) : null}
      </ol>
      {!chat.lines.length && <p className="muted">{t.empty}</p>}
      <div className="chat-form">
        <input
          ref={field}
          aria-label={t.message}
          placeholder={live ? t.write : t.reconnecting}
          value={draft}
          disabled={!live}
          onChange={(e) => edit(e.target.value)}
          onKeyDown={onKey}
        />
        <button aria-label={t.emojis} title={t.emojis} aria-expanded={picking} onClick={() => setPicking(!picking)}>
          🙂
        </button>
        <button onClick={send} disabled={!live}>
          {t.send}
        </button>
      </div>
      {chars(draft) > COUNT_FROM && <p className="muted chat-count">{`${chars(draft)}/${CHAT_MAX_CHARS}`}</p>}
      {tooFast && <p className="muted">{t.tooFast}</p>}
      {picking && (
        <div
          className="chat-emojis"
          role="group"
          aria-label={t.emojis}
          onKeyDown={(e) => e.key === 'Escape' && setPicking(false)}
        >
          {CHAT_EMOJIS.map((e) => (
            <button key={e} aria-label={e} onClick={() => insert(e)}>
              {e}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
