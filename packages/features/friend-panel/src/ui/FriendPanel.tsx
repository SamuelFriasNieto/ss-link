import type { UiChannel } from '@ss-link/core';
import { type BattleOptions, type DuoSettings, moveName } from '@ss-link/family-pokemon';
import { type LearnsetChannel, PartyList, type SpriteChannel } from '@ss-link/family-pokemon/ui';
import { type KeyboardEvent, type MouseEvent, type ReactNode, useEffect, useRef, useState } from 'react';
import type { DuoBattlePanel, DuoPanel, FriendPanelMessage, FriendPanelMsg, FriendPanelRequest, FriendView } from '../messages';

type Send = (m: FriendPanelRequest) => void;

/**
 * Un diálogo encima de la app, como la ventana Controles. Mientras está abierto, las teclas que se pulsan son suyas y no
 * llegan al juego; soltarlas sí, para que no se quede ninguna pegada. Esc es la respuesta de `onEscape`. Un clic en sus
 * botones funciona como siempre: el fondo solo evita perder el foco.
 */
function Dialog({ title, children, onEscape }: { title: string; children: ReactNode; onEscape: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => box.current?.focus(), []);
  const keyDown = (e: KeyboardEvent) => {
    e.stopPropagation();
    if (e.key === 'Escape') onEscape();
  };
  // Un clic en el fondo no se lleva el foco: si no, las teclas volverían al juego con el diálogo abierto.
  const keepFocus = (e: MouseEvent) => {
    if (e.target !== e.currentTarget) return;
    e.preventDefault();
    box.current?.focus();
  };
  return (
    <div className="modal-backdrop" onMouseDown={keepFocus}>
      <div className="modal" role="dialog" aria-modal="true" aria-label={title} tabIndex={-1} ref={box} onKeyDown={keyDown}>
        <h2>{title}</h2>
        {children}
      </div>
    </div>
  );
}

/** La pareja junto a un amigo: el botón para pedirlo, la espera o que ya lo es (ADR 0030). */
function FriendDuo({ f, send, onEnd }: { f: FriendView; send: Send; onEnd: () => void }) {
  const duo = f.duo;
  if (!duo) return null;
  if (duo.state === 'partner')
    return (
      <>
        <span className="muted"> · tu pareja</span>{' '}
        <button type="button" onClick={onEnd}>
          Deshacer pareja
        </button>
      </>
    );
  if (duo.state === 'asking')
    return (
      <>
        {' '}
        <span className="muted">{`Esperando a que ${f.name} conteste…`}</span>{' '}
        <button type="button" onClick={() => send({ t: 'duo-cancel' })}>
          Cancelar
        </button>
      </>
    );
  return (
    <>
      {' '}
      <button type="button" onClick={() => send({ t: 'duo-ask', id: f.id })}>
        Emparejar
      </button>
    </>
  );
}

/**
 * Un amigo de la sala. Su equipo va en la lista común de la familia, con la tarjeta de cada Pokémon al pasar el ratón, que se fija con un clic.
 * Todo lo que viene de él va como texto: nombres, juegos y motes nunca se interpretan como HTML.
 */
function Friend({ f, fighting, always, joinWild, noBattles, awaits, send, onEnd, channel }: { f: FriendView; fighting: boolean; always?: boolean; joinWild?: boolean; noBattles?: string; awaits?: DuoPanel['awaits']; send: Send; onEnd: () => void; channel: SpriteChannel & LearnsetChannel }) {
  return (
    <div className="friend">
      <p>
        <strong>{f.name}</strong>
        <span className="muted">{` — ${f.game ?? 'sin juego'}`}</span>
        <FriendDuo f={f} send={send} onEnd={onEnd} />
      </p>
      {f.place && <p className="muted friend-place">{`En ${f.place}`}</p>}
      {f.challenge && (
        <p>
          <button type="button" disabled={fighting || !!f.challenge.reason} onClick={() => send({ t: 'challenge-open', id: f.id })}>Retar</button>{' '}
          <span className="muted">{fighting ? `En combate con ${f.name}` : f.challenge.reason}</span>
        </p>
      )}
      {awaits && (
        // Sin diálogo: con uno abierto, las teclas no llegan al juego, y tiene que poder seguir hasta ese miembro.
        <div className="awaits">
          <p>
            <strong>{`${f.name} te espera ante ${awaits.names.join(' y ') || 'un miembro de la Liga'}.`}</strong>
          </p>
          <p className="muted">Al llegar, entras a su lado. Si te unes desde aquí, ganas la experiencia y el premio, pero tu Liga no avanza, y si perdéis vuelves al Centro Pokémon.</p>
          <button type="button" disabled={!awaits.join} onClick={() => send({ t: 'battle-join-now' })}>
            Unirme desde aquí
          </button>
        </div>
      )}
      {noBattles && <p className="muted">{`Sin combates en pareja. ${noBattles}`}</p>}
      {always && (
        <p className="muted">
          Te unes siempre a sus combates.{' '}
          <button type="button" onClick={() => send({ t: 'battle-ask-first' })}>
            Preguntarme antes
          </button>
        </p>
      )}
      {joinWild !== undefined && (
        <p>
          <label>
            <input type="checkbox" checked={joinWild} onChange={(e) => send({ t: 'wild-join', on: e.target.checked })} /> Unirme a los salvajes de mi pareja
          </label>
        </p>
      )}
      {'reason' in f.party ? (
        <p className="muted">{f.party.reason}</p>
      ) : f.party.length === 0 ? (
        <p className="muted">Sin Pokémon en el equipo</p>
      ) : (
        <PartyList mons={f.party} channel={channel} learnsets={channel} learnsetNote={f.otherGame && `${f.name} juega a otro juego: algún nivel puede no coincidir.`} />
      )}
    </div>
  );
}

/** Un combate en pareja (ADR 0038): unirse al de la pareja, esperarla, o qué movimiento olvidar al acabar. */
function BattleDialog({ battle, partner, send }: { battle: DuoBattlePanel; partner: string; send: Send }) {
  const [always, setAlways] = useState(false);
  if (battle.state === 'asked') {
    const no = () => send({ t: 'battle-answer', yes: false, always: false });
    return (
      <Dialog title="¡Combate en pareja!" onEscape={no}>
        <p>{`${battle.names.join(' y ') || 'Un entrenador'} ${battle.names.length > 1 ? 'han' : 'ha'} retado a ${partner}.`}</p>
        <p>¿Te unes? Llevas a tus tres primeros Pokémon.</p>
        <label>
          <input type="checkbox" checked={always} onChange={(e) => setAlways(e.target.checked)} /> Unirme siempre sin preguntar
        </label>
        <div className="actions">
          <button type="button" onClick={no}>
            Ahora no
          </button>
          <button type="button" className="primary" onClick={() => send({ t: 'battle-answer', yes: true, always })}>
            Unirme
          </button>
        </div>
      </Dialog>
    );
  }
  if (battle.state === 'waiting') {
    const alone = () => send({ t: 'battle-alone' });
    return (
      <Dialog title={`Esperando a ${partner}`} onEscape={alone}>
        <p>{battle.coming ? 'Se une al combate. Empezará en cuanto esté libre en su partida.' : battle.later ? `${partner} viene por la Liga: esperamos hasta que llegue aquí. Mientras, puede unirse desde donde está.` : 'Le hemos preguntado si se une al combate.'}</p>
        <div className="actions">
          <button type="button" onClick={alone}>
            Pelear a solas
          </button>
        </div>
      </Dialog>
    );
  }
  const wanted = moveName(battle.move) ?? 'un movimiento nuevo';
  const keep = () => send({ t: 'battle-learn', instead: null });
  return (
    <Dialog key={`${battle.pokemon}-${battle.move}`} title={`${battle.pokemon} quiere aprender ${wanted}`} onEscape={keep}>
      <p>Pero ya sabe cuatro movimientos. ¿Cuál olvida?</p>
      <div className="actions">
        {battle.knows.map((move, i) => (
          <button type="button" key={i} onClick={() => send({ t: 'battle-learn', instead: i })}>
            {moveName(move) ?? `Movimiento ${i + 1}`}
          </button>
        ))}
      </div>
      <div className="actions">
        <button type="button" onClick={keep}>
          {`No aprender ${wanted}`}
        </button>
      </div>
    </Dialog>
  );
}

/** Las preguntas de la pareja: la de otro jugador, y confirmar antes de deshacerla. */
function DuoDialogs({ duo, ending, send, setEnding }: { duo?: DuoPanel; ending: boolean; send: Send; setEnding: (on: boolean) => void }) {
  if (duo?.asked) {
    const no = () => send({ t: 'duo-answer', yes: false });
    return (
      <Dialog title="¿Hacer la historia en pareja?" onEscape={no}>
        <p>{`${duo.asked.name} quiere hacer la historia contigo en esta partida.`}</p>
        <p>Lo que gane cada uno contra un jefe contará en la partida del otro.</p>
        <p>Los entrenadores que venza cada uno contarán en la partida del otro.</p>
        <div className="actions">
          <button type="button" onClick={no}>
            Rechazar
          </button>
          <button type="button" className="primary" onClick={() => send({ t: 'duo-answer', yes: true })}>
            Aceptar
          </button>
        </div>
      </Dialog>
    );
  }
  if (duo?.battle) return <BattleDialog battle={duo.battle} partner={duo.partner?.name ?? 'tu pareja'} send={send} />;
  if (ending && duo?.partner) {
    const close = () => setEnding(false);
    return (
      <Dialog title={`¿Deshacer la pareja con ${duo.partner.name}?`} onEscape={close}>
        <p>Lo que ya tienes se queda en tu partida.</p>
        <div className="actions">
          <button type="button" onClick={close}>
            No
          </button>
          <button
            type="button"
            onClick={() => {
              setEnding(false);
              send({ t: 'duo-end' });
            }}
          >
            Deshacer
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

/**
 * Comparte canal con Amigos. Al abrir Ajustes → Juego pide el estado actual. Con pareja, sus ajustes, que valen también
 * cuando un combate acaba a solas; sin ella, los propios de los combates a solas (ADR 0047).
 */
export function BattleSettings({ channel }: { channel: UiChannel<FriendPanelMessage> }) {
  const msg = useFriends(channel);
  const partner = msg?.duo?.partner;
  if (partner?.settings) {
    const settings = partner.settings;
    return (
      <SettingsForm settings={settings} level="Pareja" change={(patch) => channel.post({ t: 'duo-settings', settings: { ...settings, ...patch } })}>
        <h3>Combates en pareja</h3>
        <p className="muted">Tú y {partner.name} compartís estos ajustes, también cuando uno pelea a solas. Los cambios se aplican desde el próximo combate.</p>
      </SettingsForm>
    );
  }
  const solo = msg?.solo;
  if (partner || !solo) return null;
  return (
    <SettingsForm settings={solo} level="Tu nivel" alone change={(patch) => channel.post({ t: 'solo-settings', settings: { ...solo, ...patch } })}>
      <h3>Combates a solas</h3>
      <p className="muted">Para los combates contra entrenadores. Los cambios se aplican desde el próximo combate.</p>
    </SettingsForm>
  );
}

function SettingsForm({ settings, level, alone = false, change, children }: {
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
      <select value={settings[key] ?? ''} onChange={e => change({ [key]: e.target.value === '' ? null : Number(e.target.value) })}>
        <option value="">Como en el juego</option>
        {offsets.map(n => <option key={n} value={n}>{level}{n ? (n > 0 ? ' +' : ' −') + Math.abs(n) : ''}</option>)}
      </select>
    </label>
  );
  return (
    <section className="duo-settings">
      {children}
      <label>
        Dificultad
        <select value={settings.difficulty} onChange={e => change({ difficulty: e.target.value as DuoSettings['difficulty'] })}>
          {['Normal', 'Hard', 'Harder'].map(value => <option key={value}>{value}</option>)}
        </select>
      </label>
      <small>{settings.difficulty === 'Normal' ? 'Los jefes conservan su equipo.' : settings.difficulty === 'Hard' ? 'Hasta dos Pokémon de más por jefe.' : 'Cada jefe completa su equipo si puede.'}</small>
      <h3>Igualar niveles</h3>
      {levels('bosses', 'Jefes')}
      {levels('trainers', 'Entrenadores')}
      {alone ? (
        <p className="muted">
          Solo suben los niveles del contrario. Se toma el nivel más alto de tu equipo. Como el premio lo calcula el juego con
          el nivel del último Pokémon del entrenador, a solas se gana más dinero.
        </p>
      ) : (
        <p className="muted">Solo suben los niveles del contrario. Se toma el nivel más alto de los Pokémon que lleva cada jugador al combate y se usa el menor de los dos.</p>
      )}
    </section>
  );
}

/** Interfaz del panel de amigos: lo que ve la lógica (motor) de cada jugador de la sala, y la pareja (ADR 0030). */
export function FriendPanel({ channel }: { channel: UiChannel<FriendPanelMessage> }) {
  const msg = useFriends(channel);
  const [ending, setEnding] = useState(false);
  const send: Send = (m) => channel.post(m);
  const partner = msg?.duo?.partner;
  const onEnd = () => setEnding(true);
  return (
    <>
      <h2>Amigos</h2>
      {msg?.duo?.pending?.map((place) => (
        <p key={place}>{`Para seguir la historia, entra en ${place} y vuelve a salir.`}</p>
      ))}
      {partner && !partner.here && (
        <div className="friend">
          <p>
            {`Tu pareja en esta partida: ${partner.name} · no está en la sala`}{' '}
            <button type="button" onClick={onEnd}>
              Deshacer pareja
            </button>
          </p>
        </div>
      )}
      {!msg ? (
        <p className="muted">Esperando…</p>
      ) : msg.friends.length === 0 ? (
        <p className="muted">No hay nadie más en la sala (o no estás en ninguna).</p>
      ) : (
        msg.friends.map((f) => (
          <Friend
            key={f.id}
            fighting={msg.dialog?.step === 'fighting' && msg.dialog.peer === f.id}
            f={f}
            always={f.duo?.state === 'partner' && partner?.always}
            joinWild={f.duo?.state === 'partner' && !partner?.noWild ? partner?.joinWild !== false : undefined}
            noBattles={f.duo?.state === 'partner' ? partner?.noBattles : undefined}
            awaits={f.duo?.state === 'partner' && partner?.here ? msg.duo?.awaits : undefined}
            send={send}
            onEnd={onEnd}
            channel={channel}
          />
        ))
      )}
      {msg?.dialog && <ChallengeDialog msg={msg} send={send} />}
      <DuoDialogs duo={msg?.duo} ending={ending} send={send} setEnding={setEnding} />
    </>
  );
}

const optionsKey = 'friend-panel.challenge.options';
const amount = (n: number) => '₽' + String(n).replace(/(\d)(?=\d{3}$)/, '$1 ');

function remembered(): BattleOptions {
  try {
    const saved = JSON.parse(localStorage.getItem(optionsKey) ?? 'null');
    if (saved && Number.isInteger(saved.wager) && saved.wager >= 0 && saved.wager <= 999999
      && typeof saved.exp === 'boolean' && typeof saved.double === 'boolean') return saved;
  } catch { /* El almacenamiento puede no estar disponible. */ }
  return { wager: 0, exp: false, double: false };
}

function Options({ friend, limits, send, close }: {
  friend: FriendView; limits: NonNullable<FriendView['challenge']>; send: Send; close: () => void;
}) {
  const [draft, set] = useState(remembered);
  const { max, reason } = limits;
  const wager = draft.wager >= max ? max : Math.floor(draft.wager / 100) * 100;
  const options = { wager, exp: draft.exp, double: draft.double && limits.double };
  const submit = () => {
    try { localStorage.setItem(optionsKey, JSON.stringify(options)); } catch { /* Se puede retar sin almacenamiento. */ }
    send({ t: 'challenge-send', id: friend.id, options });
  };
  return (
    <Dialog title={`Retar a ${friend.name}`} onEscape={close}>
      <strong>Apuesta · {amount(wager)}</strong>
      <div className="actions">
        <button onClick={() => set({ ...draft, wager: 0 })}>Sin apuesta</button>
        <input aria-label="Apuesta" type="range" min={0} max={Math.floor(max / 100) * 100} step={100}
          value={Math.floor(wager / 100) * 100} onChange={e => set({ ...draft, wager: Number(e.target.value) })} />
        <button onClick={() => set({ ...draft, wager: max })}>Todo</button>
      </div>
      <label><input type="checkbox" checked={options.exp} onChange={e => set({ ...draft, exp: e.target.checked })} /> Con EXP y EVs</label>
      <label><input type="checkbox" disabled={!limits.double} checked={options.double}
        onChange={e => set({ ...draft, double: e.target.checked })} /> Combate doble</label>
      {!limits.double && <p>Para un doble hacen falta dos Pokémon por equipo que puedan luchar.</p>}
      {reason && <p role="status">{reason}</p>}
      <div className="actions">
        <button onClick={close}>Cancelar</button>
        <button className="primary" disabled={!!reason} onClick={submit}>Enviar reto</button>
      </div>
    </Dialog>
  );
}

function ChallengeDialog({ msg, send }: { msg: FriendPanelMsg; send: Send }) {
  const d = msg.dialog;
  const friend = msg.friends.find(f => f.id === d?.peer);
  if (!d || !friend || d.step === 'fighting' || d.step === 'starting') return null;
  const close = () => send({ t: 'challenge-close', id: friend.id, ...('token' in d ? { token: d.token } : {}) });
  if (d.step === 'menu') return (
    <Dialog title={friend.name} onEscape={close}>
      {d.reason && <p role="status">{d.reason}</p>}
      <div className="actions">
        <button onClick={close}>Cancelar</button>
        <button className="primary" disabled={!!d.reason} onClick={() => send({ t: 'challenge-open', id: friend.id })}>Combate</button>
      </div>
    </Dialog>
  );
  if (!friend.challenge) return null;
  if (!('options' in d)) return <Options key={friend.id} friend={friend} limits={friend.challenge} send={send} close={close} />;
  const { wager, exp, double } = d.options;
  const incoming = d.step === 'incoming';
  const answer = (yes: boolean) => send({ t: 'challenge-answer', token: d.token, yes });
  return (
    <Dialog title={incoming ? `${friend.name} quiere combatir` : `Esperando a ${friend.name}`} onEscape={incoming ? () => answer(false) : close}>
      <p>{[wager ? 'Por ' + amount(wager) : 'Sin apuesta', exp ? 'Con EXP' : 'Sin EXP', double ? 'Combate doble' : 'Combate individual'].join(' · ')}</p>
      <div className="actions">
        {incoming ? <>
          <button onClick={() => answer(false)}>Rechazar</button>
          <button className="primary" onClick={() => answer(true)}>Aceptar</button>
        </> : <button onClick={close}>Cancelar reto</button>}
      </div>
    </Dialog>
  );
}
