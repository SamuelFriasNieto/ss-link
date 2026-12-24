import type { Disposable } from '@ss-link/core';
import { useEffect, useRef, useState } from 'react';
import type { LearnedMove, MoveType } from '../capabilities';
import type { LearnsetMsg, LearnsetRequest } from '../learnsets';
import type { GameNames } from '../names';

/** El canal de una funcionalidad, visto por quien solo pide por él lo que aprende un Pokémon (ADR 0066). */
export interface LearnsetChannel {
  post(m: LearnsetRequest): void;
  on(cb: (m: unknown) => void): Disposable;
}

const TYPES: Record<MoveType, string> = {
  normal: 'Normal',
  fighting: 'Lucha',
  flying: 'Volador',
  poison: 'Veneno',
  ground: 'Tierra',
  rock: 'Roca',
  bug: 'Bicho',
  ghost: 'Fantasma',
  steel: 'Acero',
  unknown: '???',
  fire: 'Fuego',
  water: 'Agua',
  grass: 'Planta',
  electric: 'Eléctrico',
  psychic: 'Psíquico',
  ice: 'Hielo',
  dragon: 'Dragón',
  dark: 'Siniestro',
};
const CATEGORIES: Record<LearnedMove['category'], string> = { physical: 'Físico', special: 'Especial', status: 'Estado' };

const isLearnset = (m: unknown): m is LearnsetMsg => {
  if (typeof m !== 'object' || m === null) return false;
  const { t, moves } = m as Partial<LearnsetMsg>;
  return t === 'learnset' && (moves === null || Array.isArray(moves));
};

/** Lo que aprende esa especie: lo pide al montarse y cuando cambia. Undefined hasta que llega; null si no se puede leer. */
function useLearnset(channel: LearnsetChannel, species: number, form: number): LearnedMove[] | null | undefined {
  const [got, setGot] = useState<LearnsetMsg | null>(null);
  const latest = useRef(channel);
  latest.current = channel;
  // Por el canal pueden ir a la vez las de otra lista (un salvaje doble): solo cuenta la que se espera aquí.
  const wanted = useRef({ species, form });
  wanted.current = { species, form };
  useEffect(() => {
    const sub = channel.on((m) => {
      if (isLearnset(m) && m.species === wanted.current.species && m.form === wanted.current.form) setGot(m);
    });
    return () => sub.dispose();
  }, [channel]);
  useEffect(() => latest.current.post({ t: 'learnset', species, form }), [species, form]);
  return got?.species === species && got.form === form ? got.moves : undefined;
}

/**
 * Los movimientos que un Pokémon aprende por nivel (ADR 0066): los que le quedan, con el siguiente ya desplegado, y con un
 * botón, los anteriores. Con `whole`, todos juntos y por orden, con los que le quedan marcados. Al pulsar uno salen sus
 * datos. Todo el texto va como texto.
 */
export function MoveList({ channel, species, form, level, names, whole = false }: { channel: LearnsetChannel; species: number; form: number; level: number; names: GameNames; whole?: boolean }) {
  const moves = useLearnset(channel, species, form);
  const [showOld, setShowOld] = useState(false);
  /** El desplegado, por su sitio en la lista; null, ninguno. Mientras no se elige, el siguiente por aprender. */
  const [chosen, setChosen] = useState<number | null>();
  if (moves === undefined) return <p className="muted">Leyendo los movimientos…</p>;
  if (moves === null) return <p className="muted">No se pueden leer los movimientos de este juego.</p>;
  const all = moves.map((move, i) => ({ move, i }));
  const next = all.filter(({ move }) => move.level > level);
  const old = all.filter(({ move }) => move.level <= level);
  const open = chosen === undefined ? next[0]?.i : chosen;
  const row = ({ move, i }: (typeof all)[number]) => (
    <li key={i}>
      <button type="button" className="learn-move" aria-expanded={open === i} onClick={() => setChosen(open === i ? null : i)}>
        <span className="learn-level">{`Nv. ${move.level}`}</span>
        <span className="learn-name">
          {names.move(move.id)}
          {whole && move.level > level && <span className="learn-ahead" role="img" aria-label="Por aprender" />}
        </span>
        <span className={`move-type type-${move.type}`}>{TYPES[move.type]}</span>
      </button>
      {open === i && (
        <div className="learn-detail">
          <dl className="learn-facts">
            {[
              ['Categoría', CATEGORIES[move.category]],
              ['Potencia', move.power ?? '—'],
              ['Precisión', move.accuracy ?? '—'],
              ['PP', move.pp],
            ].map(([label, value]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
          {move.description && <p>{move.description}</p>}
        </div>
      )}
    </li>
  );
  const none = <p className="muted">Ya no aprende más movimientos por nivel.</p>;
  if (whole)
    return (
      <>
        {next.length > 0 ? <p className="muted">{`Marcados, los que aprende después del Nv. ${level}.`}</p> : none}
        <ul className="learn-list" aria-label="Movimientos por nivel">
          {all.map(row)}
        </ul>
      </>
    );
  return (
    <>
      {next.length > 0 ? (
        <ul className="learn-list" aria-label="Por aprender">
          {next.map(row)}
        </ul>
      ) : (
        none
      )}
      {old.length > 0 && (
        <button type="button" className="learn-old" aria-expanded={showOld} onClick={() => setShowOld(!showOld)}>
          {showOld ? 'Ocultar los anteriores' : `Ver los anteriores (${old.length})`}
        </button>
      )}
      {showOld && (
        <ul className="learn-list" aria-label="Anteriores">
          {old.map(row)}
        </ul>
      )}
    </>
  );
}
