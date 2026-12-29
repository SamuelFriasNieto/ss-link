import type { Locale, UiChannel } from '@ss-link/core';
import { Dialog } from '@ss-link/family-pokemon/ui';
import type { RematchMsg, RematchRequest } from '../messages';
import { texts } from '../texts';
import { useRematch } from './useRematch';

/** La pregunta, encima del juego (también a pantalla completa). Mientras está, el entrenador espera. */
export function RematchQuestion({ channel, locale }: { channel: UiChannel<RematchMsg | RematchRequest>; locale: Locale }) {
  const t = texts[locale].question;
  const ask = useRematch(channel)?.ask;
  if (!ask) return null;
  const answer = (yes: boolean) => channel.post({ t: 'answer', yes });
  return (
    <Dialog title={t.title} onEscape={() => answer(false)}>
      <p>{ask.leader ? t.leader : t.trainer}</p>
      <div className="actions">
        <button type="button" onClick={() => answer(false)}>
          {t.no}
        </button>
        <button type="button" className="primary" onClick={() => answer(true)}>
          {t.yes}
        </button>
      </div>
    </Dialog>
  );
}
