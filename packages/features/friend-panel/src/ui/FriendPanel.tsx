import type { Locale, UiChannel } from '@ss-link/core';
import type { BattleOptions, DuoSettings, GameNames } from '@ss-link/family-pokemon';
import { Dialog, type LearnsetChannel, PartyList, Person, type SpriteChannel, useGameNames } from '@ss-link/family-pokemon/ui';
import { type ReactNode, useEffect, useState } from 'react';
import type { DuoBattlePanel, DuoPanel, FriendPanelMessage, FriendPanelMsg, FriendPanelRequest, FriendView } from '../messages';
import { texts } from '../texts';
import type { Texts } from '../texts/es';
import { TradeDialog } from './TradeDialog';

type Send = (m: FriendPanelRequest) => void;

/** Una persona de la sala, como la da la app: existe aunque no tenga juego o la lógica aún no la conozca. */
export interface RoomPerson {
  id: string;
  name: string;
  /** Lo que juega, o null sin juego. */
  game: string | null;
  /** Un aviso sobre ella (usa otra versión de la app). */
  note?: string;
}

/** Pedir a un amigo ser su pareja (ADR 0030). Destaca a propósito: había quien no lo encontraba (#612). */
function PartnerUp({ t, onAsk }: { t: Texts; onAsk: () => void }) {
  return (
    <button type="button" className="primary partner-up" onClick={onAsk}>
      {t.duo.ask}
    </button>
  );
}

/** Lo que espera una respuesta: se ve sin abrir al amigo. */
function Waiting({ t, f, awaits, send }: { t: Texts; f: FriendView; awaits?: DuoPanel['awaits']; send: Send }) {
  if (f.duo?.state === 'asking')
    return (
      <p className="person-waiting">
        <span className="muted">{t.duo.waiting(f.name)}</span>
        <button type="button" onClick={() => send({ t: 'duo-cancel' })}>
          {t.cancel}
        </button>
      </p>
    );
  if (!awaits) return null;
  return (
    // Sin diálogo: con uno abierto, las teclas no llegan al juego, y tiene que poder seguir hasta ese miembro.
    <div className="awaits">
      <p>
        <strong>{t.battle.awaits(f.name, awaits.names)}</strong>
      </p>
      <p className="muted">{t.battle.awaitsMore}</p>
      <button type="button" disabled={!awaits.join} onClick={() => send({ t: 'battle-join-now' })}>
        {t.battle.joinFromHere}
      </button>
    </div>
  );
}

/** Un amigo abierto: lo que se puede hacer con él, lo de la pareja y su equipo entero, con la tarjeta de cada Pokémon. */
function FriendMore({
  locale,
  f,
  fighting,
  partner,
  actions,
  send,
  partnerUp,
  onEnd,
  channel,
}: {
  locale: Locale;
  f: FriendView;
  fighting: boolean;
  partner?: DuoPanel['partner'];
  actions?: ReactNode;
  send: Send;
  /** El botón de pedirle ser pareja, si no está ya a la vista bajo su nombre. */
  partnerUp?: ReactNode;
  onEnd: () => void;
  channel: SpriteChannel & LearnsetChannel;
}) {
  const t = texts[locale];
  const why = fighting ? t.friend.fighting(f.name) : f.challenge?.reason;
  return (
    <>
      <div className="person-actions">
        {partnerUp}
        {f.challenge && (
          <button type="button" disabled={fighting || !!f.challenge.reason} onClick={() => send({ t: 'challenge-open', id: f.id })}>
            {t.challenge.button}
          </button>
        )}
        {f.trade && (
          <button type="button" disabled={!!f.trade.reason} onClick={() => send({ t: 'trade-ask', id: f.id })}>
            {t.trade.button}
          </button>
        )}
        {actions}
        {f.duo?.state === 'partner' && (
          <button type="button" onClick={onEnd}>
            {t.duo.end}
          </button>
        )}
      </div>
      {why && <p className="muted">{why}</p>}
      {f.trade?.reason && f.trade.reason !== why && <p className="muted">{t.trade.unavailable(f.trade.reason)}</p>}
      {partner?.noBattles && <p className="muted">{t.battle.unavailable(partner.noBattles)}</p>}
      {partner?.always && (
        <p className="muted">
          {t.battle.always}{' '}
          <button type="button" onClick={() => send({ t: 'battle-ask-first' })}>
            {t.battle.askFirst}
          </button>
        </p>
      )}
      {partner && !partner.noWild && (
        <p>
          <label>
            <input type="checkbox" checked={partner.joinWild !== false} onChange={(e) => send({ t: 'wild-join', on: e.target.checked })} /> {t.battle.joinWild}
          </label>
        </p>
      )}
      {f.place && f.game && <p className="muted">{t.friend.playing(f.game)}</p>}
      {'reason' in f.party ? (
        <p className="muted">{f.party.reason}</p>
      ) : f.party.length === 0 ? (
        <p className="muted">{t.friend.emptyParty}</p>
      ) : (
        <PartyList locale={locale} mons={f.party} channel={channel} learnsets={channel} learnsetNote={f.otherGame && t.friend.otherGame(f.name)} />
      )}
    </>
  );
}

/** Un combate en pareja (ADR 0038): unirse al de la pareja, esperarla, o qué movimiento olvidar al acabar. */
function BattleDialog({ locale, battle, partner, send, names }: { locale: Locale; battle: DuoBattlePanel; partner: string; send: Send; names: GameNames }) {
  const t = texts[locale].battle;
  const [always, setAlways] = useState(false);
  if (battle.state === 'asked') {
    const no = () => send({ t: 'battle-answer', yes: false, always: false });
    return (
      <Dialog title={t.asked.title} onEscape={no}>
        <p>{t.asked.who(battle.names, partner)}</p>
        <p>{t.asked.question}</p>
        <label>
          <input type="checkbox" checked={always} onChange={(e) => setAlways(e.target.checked)} /> {t.asked.always}
        </label>
        <div className="actions">
          <button type="button" onClick={no}>
            {t.asked.no}
          </button>
          <button type="button" className="primary" onClick={() => send({ t: 'battle-answer', yes: true, always })}>
            {t.asked.yes}
          </button>
        </div>
      </Dialog>
    );
  }
  if (battle.state === 'waiting') {
    const alone = () => send({ t: 'battle-alone' });
    return (
      <Dialog title={t.waiting.title(partner)} onEscape={alone}>
        <p>{battle.coming ? t.waiting.coming : battle.later ? t.waiting.later(partner) : t.waiting.asking}</p>
        <div className="actions">
          <button type="button" onClick={alone}>
            {t.waiting.alone}
          </button>
        </div>
      </Dialog>
    );
  }
  const wanted = names.move(battle.move);
  const keep = () => send({ t: 'battle-learn', instead: null });
  return (
    <Dialog key={`${battle.pokemon}-${battle.move}`} title={t.learn.title(battle.pokemon, wanted)} onEscape={keep}>
      <p>{t.learn.question}</p>
      <div className="actions">
        {battle.knows.map((move, i) => (
          <button type="button" key={i} onClick={() => send({ t: 'battle-learn', instead: i })}>
            {names.move(move)}
          </button>
        ))}
      </div>
      <div className="actions">
        <button type="button" onClick={keep}>
          {t.learn.skip(wanted)}
        </button>
      </div>
    </Dialog>
  );
}

/** Lo que supone ser pareja: lo leen los dos antes de decidir. */
function Shares({ t }: { t: Texts['duo']['shares'] }) {
  return (
    <>
      <p>{t.battles}</p>
      <p>{t.bosses}</p>
      <p>{t.trainers}</p>
      <p>
        <strong>{t.forGood}</strong>
      </p>
      <p className="muted">{t.map}</p>
    </>
  );
}

const explainKey = 'friend-panel.duo.explain';

/** Si se explica lo que se comparte antes de pedir la pareja. Es de la ventana: se quita en la propia explicación y se recupera en Ajustes. */
function explains(): boolean {
  try {
    return localStorage.getItem(explainKey) !== 'false';
  } catch {
    return true;
  }
}

function setExplains(on: boolean) {
  try {
    localStorage.setItem(explainKey, String(on));
  } catch {
    /* Sin almacenamiento, se explica siempre. */
  }
}

/** Antes de pedir la pareja. «No volver a mostrar» solo se recuerda si se pide: al cancelar no se ha decidido nada. */
function AskDialog({ t: all, friend, send, close }: { t: Texts; friend: FriendView; send: Send; close: () => void }) {
  const t = all.duo;
  const [skip, setSkip] = useState(false);
  return (
    <Dialog title={t.asking.title(friend.name)} onEscape={close}>
      <Shares t={t.shares} />
      <label>
        <input type="checkbox" checked={skip} onChange={(e) => setSkip(e.target.checked)} /> {t.asking.skip}
      </label>
      <div className="actions">
        <button type="button" onClick={close}>
          {all.cancel}
        </button>
        <button
          type="button"
          className="primary"
          onClick={() => {
            if (skip) setExplains(false);
            close();
            send({ t: 'duo-ask', id: friend.id });
          }}
        >
          {t.asking.yes}
        </button>
      </div>
    </Dialog>
  );
}

/** Las preguntas de la pareja: la de otro jugador, y confirmar antes de pedirla o de deshacerla. */
function DuoDialogs({
  locale,
  duo,
  asking,
  ending,
  send,
  setAsking,
  setEnding,
  names,
}: {
  locale: Locale;
  duo?: DuoPanel;
  /** A quién se le va a pedir. */
  asking?: FriendView;
  ending: boolean;
  send: Send;
  setAsking: (id: string | null) => void;
  setEnding: (on: boolean) => void;
  names: GameNames;
}) {
  const all = texts[locale];
  const t = all.duo;
  if (duo?.asked) {
    const no = () => send({ t: 'duo-answer', yes: false });
    return (
      <Dialog title={t.asked.title} onEscape={no}>
        <p>{t.asked.who(duo.asked.name)}</p>
        <Shares t={t.shares} />
        <div className="actions">
          <button type="button" onClick={no}>
            {all.decline}
          </button>
          <button type="button" className="primary" onClick={() => send({ t: 'duo-answer', yes: true })}>
            {all.accept}
          </button>
        </div>
      </Dialog>
    );
  }
  if (duo?.battle) return <BattleDialog locale={locale} battle={duo.battle} partner={duo.partner?.name ?? t.partner} send={send} names={names} />;
  if (asking) return <AskDialog t={all} friend={asking} send={send} close={() => setAsking(null)} />;
  if (ending && duo?.partner) {
    const close = () => setEnding(false);
    return (
      <Dialog title={t.ending.title(duo.partner.name)} onEscape={close}>
        <p>{t.ending.keep}</p>
        <div className="actions">
          <button type="button" onClick={close}>
            {t.ending.no}
          </button>
          <button
            type="button"
            onClick={() => {
              setEnding(false);
              send({ t: 'duo-end' });
            }}
          >
            {t.ending.yes}
          </button>
        </div>
      </Dialog>
    );
  }
  return null;
}

const offsets = Array.from({ length: 101 }, (_, i) => i - 50);

function useFriends(channel: UiChannel<FriendPanelMessage>) {
  const [msg, setMsg] = useState<FriendPanelMsg | null>(null);
  useEffect(() => {
    const sub = channel.on((m) => {
      if ('friends' in m) setMsg(m);
    });
    channel.post({ t: 'ready' }); // su primer mensaje puede haber salido antes de montarse
    return () => sub.dispose();
  }, [channel]);
  return msg;
}

/** Lo de Amigos en Ajustes → Partida: los combates y si se explica lo de la pareja antes de pedirla. */
export function BattleSettings({ locale, channel }: { locale: Locale; channel: UiChannel<FriendPanelMessage> }) {
  return (
    <>
      <Battles locale={locale} channel={channel} />
      <ExplainSetting t={texts[locale].settings} />
    </>
  );
}

function ExplainSetting({ t }: { t: Texts['settings'] }) {
  const [on, setOn] = useState(explains);
  return (
    <section>
      <h3>{t.story}</h3>
      <label>
        <input
          type="checkbox"
          checked={on}
          onChange={(e) => {
            setOn(e.target.checked);
            setExplains(e.target.checked);
          }}
        />{' '}
        {t.explain}
      </label>
    </section>
  );
}

/**
 * Comparte canal con Amigos. Al abrir Ajustes → Partida pide el estado actual. Con pareja, sus ajustes, que valen también
 * cuando un combate acaba a solas; sin ella, los propios de los combates a solas (ADR 0047).
 */
function Battles({ locale, channel }: { locale: Locale; channel: UiChannel<FriendPanelMessage> }) {
  const t = texts[locale].settings;
  const msg = useFriends(channel);
  const partner = msg?.duo?.partner;
  if (partner?.settings) {
    const settings = partner.settings;
    return (
      <SettingsForm t={t} settings={settings} level={t.duoLevel} change={(patch) => channel.post({ t: 'duo-settings', settings: { ...settings, ...patch } })}>
        <h3>{t.duo}</h3>
        <p className="muted">{t.duoMore(partner.name)}</p>
      </SettingsForm>
    );
  }
  const solo = msg?.solo;
  if (partner || !solo) return null;
  return (
    <SettingsForm t={t} settings={solo} level={t.soloLevel} alone change={(patch) => channel.post({ t: 'solo-settings', settings: { ...solo, ...patch } })}>
      <h3>{t.solo}</h3>
      <p className="muted">{t.soloMore}</p>
    </SettingsForm>
  );
}

function SettingsForm({
  t,
  settings,
  level,
  alone = false,
  change,
  children,
}: {
  t: Texts['settings'];
  settings: DuoSettings;
  /** Con qué se iguala: «Pareja», «Tu nivel». */
  level: string;
  alone?: boolean;
  change: (patch: Partial<DuoSettings>) => void;
  children: ReactNode;
}) {
  const levels = (key: 'bosses' | 'trainers', label: string) => (
    <label>
      {label}
      <select value={settings[key] ?? ''} onChange={(e) => change({ [key]: e.target.value === '' ? null : Number(e.target.value) })}>
        <option value="">{t.asInGame}</option>
        {offsets.map((n) => (
          <option key={n} value={n}>
            {level}
            {n ? (n > 0 ? ' +' : ' −') + Math.abs(n) : ''}
          </option>
        ))}
      </select>
    </label>
  );
  return (
    <section className="duo-settings">
      {children}
      <label>
        {t.difficulty}
        <select value={settings.difficulty} onChange={(e) => change({ difficulty: e.target.value as DuoSettings['difficulty'] })}>
          {['Normal', 'Hard', 'Harder'].map((value) => (
            <option key={value}>{value}</option>
          ))}
        </select>
      </label>
      <small>{t.difficulties[settings.difficulty]}</small>
      <h3>{t.levels}</h3>
      {levels('bosses', t.bosses)}
      {levels('trainers', t.trainers)}
      {alone ? <p className="muted">{t.soloLevelsMore}</p> : <p className="muted">{t.duoLevelsMore}</p>}
    </section>
  );
}

export interface FriendPanelProps {
  locale: Locale;
  channel: UiChannel<FriendPanelMessage>;
  /** Quién hay en la sala, sin ti: lo dice la app. */
  people: readonly RoomPerson[];
  /** Cada persona, en una línea. */
  compact?: boolean;
  /** Lo que otras funcionalidades dejan hacer con cada persona: sale con lo de esta al abrirla. */
  actions?(person: RoomPerson): ReactNode;
}

/**
 * Los demás de la sala, cada uno una vez (ADR 0022), con lo que la lógica (motor) sabe de él, y la pareja (ADR 0030). Solo
 * hay uno abierto a la vez. Todo lo que viene de ellos va como texto: nombres, juegos y motes nunca se interpretan como HTML.
 */
export function FriendPanel({ locale, channel, people, compact, actions }: FriendPanelProps) {
  const t = texts[locale];
  const msg = useFriends(channel);
  // Al montarse, aunque aún no haya pregunta: así los de la ROM ya están cuando un Pokémon quiere aprender un movimiento.
  const names = useGameNames(channel, locale);
  const [ending, setEnding] = useState(false);
  const [askingId, setAsking] = useState<string | null>(null);
  // Un reto o un intercambio que se ve: con la explicación encima, Esc lo rechazaría sin haberlo leído.
  const challenged = (!!msg?.dialog && msg.dialog.step !== 'starting' && msg.dialog.step !== 'fighting') || (!!msg?.trade && msg.trade.step !== 'trading');
  // Si ya no se le puede pedir, lo ha pedido él antes o hay un reto o un intercambio, se olvida: que no vuelva a salir sola más tarde.
  const asking = msg?.duo?.asked || challenged ? undefined : msg?.friends.find((f) => f.id === askingId && f.duo?.state === 'none');
  useEffect(() => {
    if (askingId && !asking) setAsking(null);
  }, [askingId, asking]);
  const [open, setOpen] = useState<string | null>(null);
  const send: Send = (m) => channel.post(m);
  const partner = msg?.duo?.partner;
  // Solo se le pide a uno cada vez: mientras contesta, no se ofrece con los demás.
  const waiting = msg?.friends.some((f) => f.duo?.state === 'asking');
  const onEnd = () => setEnding(true);
  // Con su otro juego no se sabe qué partida es la suya: se la reconoce por el nombre.
  const away = msg?.friends.some((f) => f.otherGeneration && f.name === partner?.name) ? t.duo.otherGeneration : t.duo.notInRoom;
  return (
    <>
      {msg?.duo?.pending?.map((place) => (
        <p key={place} className="room-news">
          {t.duo.goTo(place)}
        </p>
      ))}
      {partner && !partner.here && (
        <p className="person-waiting">
          <span>{t.duo.absent(partner.name, away)}</span>
          <button type="button" onClick={onEnd}>
            {t.duo.end}
          </button>
        </p>
      )}
      {people.map((p) => {
        const f = msg?.friends.find((v) => v.id === p.id);
        const mine = f?.duo?.state === 'partner';
        const warning = f?.otherGeneration && 'reason' in f.party ? f.party.reason : undefined;
        const partnerUp = f?.duo?.state === 'none' && !waiting && (
          <PartnerUp t={t} onAsk={() => (explains() ? setAsking(f.id) : send({ t: 'duo-ask', id: f.id }))} />
        );
        const opens = !!f && !f.otherGeneration; // de otra generación, no hay nada que hacer con él
        return (
          <Person
            locale={locale}
            key={p.id}
            name={p.name}
            tag={mine ? t.duo.tag : undefined}
            where={f?.place ?? p.game ?? t.noGame}
            note={[p.note, warning].filter(Boolean).join('. ') || undefined}
            mons={f && Array.isArray(f.party) ? f.party : undefined}
            channel={channel}
            compact={compact}
            below={
              f && (
                <>
                  {msg?.trade?.step === 'trading' && msg.trade.peer === f.id && <p className="person-waiting">{t.trade.trading(f.name)}</p>}
                  <Waiting t={t} f={f} awaits={mine && partner?.here ? msg?.duo?.awaits : undefined} send={send} />
                  {!compact && partnerUp}
                </>
              )
            }
            open={opens && open === p.id}
            onToggle={opens ? () => setOpen(open === p.id ? null : p.id) : undefined}
          >
            {f && (
              <FriendMore
                locale={locale}
                f={f}
                fighting={msg?.dialog?.step === 'fighting' && msg.dialog.peer === f.id}
                partner={mine ? partner : undefined}
                actions={actions?.(p)}
                send={send}
                partnerUp={compact && partnerUp}
                onEnd={onEnd}
                channel={channel}
              />
            )}
          </Person>
        );
      })}
      {msg?.trade && <TradeDialog locale={locale} trade={msg.trade} friends={msg.friends} send={send} channel={channel} />}
      {msg?.dialog && <ChallengeDialog t={t} msg={msg} send={send} />}
      <DuoDialogs locale={locale} duo={msg?.duo} asking={asking} ending={ending} send={send} setAsking={setAsking} setEnding={setEnding} names={names} />
    </>
  );
}

const optionsKey = 'friend-panel.challenge.options';

function remembered(): BattleOptions {
  try {
    const saved = JSON.parse(localStorage.getItem(optionsKey) ?? 'null');
    if (
      saved &&
      Number.isInteger(saved.wager) &&
      saved.wager >= 0 &&
      saved.wager <= 999999 &&
      typeof saved.exp === 'boolean' &&
      typeof saved.double === 'boolean'
    )
      return saved;
  } catch {
    /* El almacenamiento puede no estar disponible. */
  }
  return { wager: 0, exp: false, double: false };
}

function Options({
  t: all,
  friend,
  limits,
  send,
  close,
}: {
  t: Texts;
  friend: FriendView;
  limits: NonNullable<FriendView['challenge']>;
  send: Send;
  close: () => void;
}) {
  const t = all.challenge;
  const [draft, set] = useState(remembered);
  const { max, reason } = limits;
  const wager = draft.wager >= max ? max : Math.floor(draft.wager / 100) * 100;
  const options = { wager, exp: draft.exp, double: draft.double && limits.double };
  const submit = () => {
    try {
      localStorage.setItem(optionsKey, JSON.stringify(options));
    } catch {
      /* Se puede retar sin almacenamiento. */
    }
    send({ t: 'challenge-send', id: friend.id, options });
  };
  return (
    <Dialog title={t.title(friend.name)} onEscape={close}>
      <strong>
        {t.wager} · {t.money(wager)}
      </strong>
      <div className="actions">
        <button onClick={() => set({ ...draft, wager: 0 })}>{t.noWager}</button>
        <input
          aria-label={t.wager}
          type="range"
          min={0}
          max={Math.floor(max / 100) * 100}
          step={100}
          value={Math.floor(wager / 100) * 100}
          onChange={(e) => set({ ...draft, wager: Number(e.target.value) })}
        />
        <button onClick={() => set({ ...draft, wager: max })}>{t.all}</button>
      </div>
      <label>
        <input type="checkbox" checked={options.exp} onChange={(e) => set({ ...draft, exp: e.target.checked })} /> {t.exp}
      </label>
      <label>
        <input type="checkbox" disabled={!limits.double} checked={options.double} onChange={(e) => set({ ...draft, double: e.target.checked })} /> {t.double}
      </label>
      {!limits.double && <p>{t.needTwo}</p>}
      {reason && <p role="status">{reason}</p>}
      <div className="actions">
        <button onClick={close}>{all.cancel}</button>
        <button className="primary" disabled={!!reason} onClick={submit}>
          {t.send}
        </button>
      </div>
    </Dialog>
  );
}

function ChallengeDialog({ t: all, msg, send }: { t: Texts; msg: FriendPanelMsg; send: Send }) {
  const t = all.challenge;
  const d = msg.dialog;
  const friend = msg.friends.find((f) => f.id === d?.peer);
  if (!d || !friend || d.step === 'fighting' || d.step === 'starting') return null;
  const close = () => send({ t: 'challenge-close', id: friend.id, ...('token' in d ? { token: d.token } : {}) });
  if (d.step === 'menu')
    return (
      <Dialog title={friend.name} onEscape={close}>
        {d.reason && <p role="status">{d.reason}</p>}
        {d.noTrades && d.noTrades !== d.reason && <p role="status">{all.trade.unavailable(d.noTrades)}</p>}
        <div className="actions">
          <button onClick={close}>{all.cancel}</button>
          <button disabled={!!d.noTrades} onClick={() => send({ t: 'trade-ask', id: friend.id })}>
            {all.trade.button}
          </button>
          <button className="primary" disabled={!!d.reason} onClick={() => send({ t: 'challenge-open', id: friend.id })}>
            {t.battle}
          </button>
        </div>
      </Dialog>
    );
  if (!friend.challenge) return null;
  if (!('options' in d)) return <Options key={friend.id} t={all} friend={friend} limits={friend.challenge} send={send} close={close} />;
  const { wager, exp, double } = d.options;
  const incoming = d.step === 'incoming';
  const answer = (yes: boolean) => send({ t: 'challenge-answer', token: d.token, yes });
  return (
    <Dialog title={incoming ? t.incoming(friend.name) : t.outgoing(friend.name)} onEscape={incoming ? () => answer(false) : close}>
      <p>{[wager ? t.forMoney(t.money(wager)) : t.noWager, exp ? t.withExp : t.withoutExp, double ? t.double : t.single].join(' · ')}</p>
      <div className="actions">
        {incoming ? (
          <>
            <button onClick={() => answer(false)}>{all.decline}</button>
            <button className="primary" onClick={() => answer(true)}>
              {all.accept}
            </button>
          </>
        ) : (
          <button onClick={close}>{t.withdraw}</button>
        )}
      </div>
    </Dialog>
  );
}
