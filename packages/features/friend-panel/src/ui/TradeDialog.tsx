import type { Locale } from '@ss-link/core';
import { lookOf } from '@ss-link/family-pokemon';
import { Dialog, MonSprite, PartyList, type SpriteChannel, useSprites } from '@ss-link/family-pokemon/ui';
import type { FriendPanelRequest, FriendView, TradePanel } from '../messages';
import { texts } from '../texts';

type Send = (m: FriendPanelRequest) => void;
type Choosing = Extract<TradePanel, { step: 'choosing' }>;

/** Elegir uno propio. Los que no se pueden dar salen apagados, con su motivo. */
function Mine({ locale, trade, send, channel }: { locale: Locale; trade: Choosing; send: Send; channel: SpriteChannel }) {
  const t = texts[locale].trade;
  const spriteOf = useSprites(
    channel,
    trade.party.map((p) => lookOf(p.mon)),
  );
  return (
    <ul className="trade-party" aria-label={t.choose}>
      {trade.party.map(({ mon: own, blocked }, i) => (
        <li key={`${own.pid}-${i}`}>
          <button
            type="button"
            disabled={blocked !== null}
            aria-pressed={trade.chosen === i}
            onClick={() => send({ t: 'trade-choose', token: trade.token, slot: trade.chosen === i ? null : i })}
          >
            <MonSprite sprite={spriteOf(lookOf(own))} />
            <span className="mon-name">{own.egg ? t.egg : own.nickname}</span>
            {!own.egg && <span className="mon-level">{t.level(own.level)}</span>}
            {blocked && <small className="muted">{blocked}</small>}
          </button>
        </li>
      ))}
    </ul>
  );
}

/** Qué da cada uno, y decir que sí a los dos Pokémon que se ven. */
function ChoosingDialog({ locale, trade, name, send, channel }: { locale: Locale; trade: Choosing; name: string; send: Send; channel: SpriteChannel }) {
  const t = texts[locale].trade;
  const { token } = trade;
  const close = () => send({ t: 'trade-close', token });
  const { chosen, theirs, confirmed, theyConfirmed, waiting, busy } = trade;
  const status = waiting ? t.stillTrading(name) : confirmed ? t.waitingYes(name) : theyConfirmed ? t.theyConfirmed(name) : null;
  return (
    <Dialog title={t.title(name)} onEscape={close}>
      <div className="trade-sides">
        <section>
          <h3>{t.yours}</h3>
          <Mine locale={locale} trade={trade} send={send} channel={channel} />
        </section>
        <section>
          <h3>{t.theirs(name)}</h3>
          {theirs ? <PartyList locale={locale} mons={[theirs.mon]} channel={channel} /> : !waiting && <p className="muted">{t.choosing(name)}</p>}
          {theirs?.refused && <p role="alert">{theirs.refused}</p>}
        </section>
      </div>
      {status && <p role="status">{status}</p>}
      {busy && <p role="status">{busy}</p>}
      <p className="muted">{t.saves}</p>
      <div className="actions">
        <button type="button" onClick={close}>
          {t.leave}
        </button>
        {confirmed ? (
          <button type="button" onClick={() => send({ t: 'trade-confirm', token, on: false })}>
            {t.unconfirm}
          </button>
        ) : (
          <button
            type="button"
            className="primary"
            disabled={chosen === null || !theirs || theirs.refused !== null || busy !== null}
            onClick={() => send({ t: 'trade-confirm', token, on: true })}
          >
            {t.confirm}
          </button>
        )}
      </div>
    </Dialog>
  );
}

/**
 * Un intercambio (ADR 0082): la petición, qué da cada uno y el momento en que se paran los dos juegos. Una vez en marcha no
 * hay diálogo: la escena es del juego, y necesita sus teclas.
 */
export function TradeDialog({
  locale,
  trade,
  friends,
  send,
  channel,
}: {
  locale: Locale;
  trade: TradePanel;
  friends: FriendView[];
  send: Send;
  channel: SpriteChannel;
}) {
  const all = texts[locale];
  const t = all.trade;
  const { token } = trade;
  const name = friends.find((f) => f.id === trade.peer)?.name ?? all.otherPlayer;
  const close = () => send({ t: 'trade-close', token });
  if (trade.step === 'choosing') return <ChoosingDialog locale={locale} trade={trade} name={name} send={send} channel={channel} />;
  if (trade.step === 'preparing')
    return (
      <Dialog title={t.title(name)} onEscape={() => {}}>
        <p role="status">{t.preparing}</p>
      </Dialog>
    );
  if (trade.step === 'incoming') {
    const answer = (yes: boolean) => send({ t: 'trade-answer', token, yes });
    return (
      <Dialog title={t.incoming(name)} onEscape={() => answer(false)}>
        <div className="actions">
          <button type="button" onClick={() => answer(false)}>
            {all.decline}
          </button>
          <button type="button" className="primary" onClick={() => answer(true)}>
            {all.accept}
          </button>
        </div>
      </Dialog>
    );
  }
  if (trade.step === 'outgoing')
    return (
      <Dialog title={t.outgoing(name)} onEscape={close}>
        <div className="actions">
          <button type="button" onClick={close}>
            {t.withdraw}
          </button>
        </div>
      </Dialog>
    );
  return null;
}
