import type { UiChannel } from '@ss-link/core';
import { speciesName } from '@ss-link/family-pokemon';
import { PartyList } from '@ss-link/family-pokemon/ui';
import { type KeyboardEvent, type MouseEvent, type ReactNode, useEffect, useRef, useState } from 'react';
import type { DuoPanel, FriendPanelMsg, FriendPanelRequest, FriendView } from '../messages';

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
      {duo.note && <span className="muted">{` ${duo.note}`}</span>}
    </>
  );
}

/**
 * Un amigo de la sala. Su equipo va en la lista común de la familia, con la tarjeta de cada Pokémon al pasar el ratón.
 * Todo lo que viene de él va como texto: nombres, juegos y motes nunca se interpretan como HTML.
 */
function Friend({ f, news, send, onEnd }: { f: FriendView; news?: string; send: Send; onEnd: () => void }) {
  const sameReason = 'reason' in f.position && 'reason' in f.party && f.position.reason === f.party.reason;
  return (
    <div className="friend">
      <p>
        <strong>{f.name}</strong>
        <span className="muted">{` — ${f.game ?? 'sin juego'}`}</span>
        <FriendDuo f={f} send={send} onEnd={onEnd} />
      </p>
      {news && <p>{news}</p>}
      {sameReason ? (
        <p className="muted">{(f.party as { reason: string }).reason}</p>
      ) : (
        <>
          <p className="mono">{'reason' in f.position ? f.position.reason : `Mapa ${f.position.mapId} · X ${f.position.x} · Y ${f.position.y}`}</p>
          {'reason' in f.party ? (
            <p className="muted">{f.party.reason}</p>
          ) : f.party.length === 0 ? (
            <p className="muted">Sin Pokémon en el equipo</p>
          ) : (
            <PartyList
              items={f.party.map((m, i) => ({
                key: `${m.pid}-${i}`,
                label: `${m.nickname} (${speciesName(m.species)}) Nv. ${m.level} — PS ${m.hp}/${m.maxHp}`,
                // Sin detalle (un huevo, o un amigo con una versión anterior de la app) no hay tarjeta.
                card: m.details ? { species: m.species, ...m.details } : null,
              }))}
            />
          )}
        </>
      )}
    </div>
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
          <button type="button" onClick={() => send({ t: 'duo-answer', yes: true })}>
            Aceptar
          </button>
        </div>
      </Dialog>
    );
  }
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

/** Interfaz del panel de amigos: lo que ve la lógica (motor) de cada jugador de la sala, y la pareja (ADR 0030). */
export function FriendPanel({ channel }: { channel: UiChannel<FriendPanelMsg | FriendPanelRequest> }) {
  const [msg, setMsg] = useState<FriendPanelMsg | null>(null);
  const [ending, setEnding] = useState(false);
  useEffect(() => {
    const sub = channel.on((m) => {
      if ('friends' in m) setMsg(m);
    });
    channel.post({ t: 'ready' }); // su primer mensaje puede haber salido antes de montarse
    return () => sub.dispose();
  }, [channel]);
  const send: Send = (m) => channel.post(m);
  const partner = msg?.duo?.partner;
  const onEnd = () => setEnding(true);
  return (
    <>
      <h2>Amigos</h2>
      {partner && !partner.here && (
        <div className="friend">
          <p>
            {`Tu pareja en esta partida: ${partner.name} · no está en la sala`}{' '}
            <button type="button" onClick={onEnd}>
              Deshacer pareja
            </button>
          </p>
          {partner.news && <p>{partner.news}</p>}
        </div>
      )}
      {!msg ? (
        <p className="muted">Esperando…</p>
      ) : msg.friends.length === 0 ? (
        <p className="muted">No hay nadie más en la sala (o no estás en ninguna).</p>
      ) : (
        msg.friends.map((f) => (
          <Friend key={f.id} f={f} news={f.duo?.state === 'partner' && partner?.here ? partner.news : undefined} send={send} onEnd={onEnd} />
        ))
      )}
      <DuoDialogs duo={msg?.duo} ending={ending} send={send} setEnding={setEnding} />
    </>
  );
}
