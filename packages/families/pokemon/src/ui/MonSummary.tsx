import type { ReactNode } from 'react';
import type { Sprite } from '../capabilities';
import { baseStats, baseStatsTotal } from '../gen4/base-stats';
import type { MonMove, StatSet } from '../gen4/pk4';
import { speciesTypes } from '../gen4/types';
import type { MonField } from '../mon-fields';
import { type GameNames, gameNames } from '../names';
import { natureInfo } from '../nature';
import { speciesName } from '../species';
import type { WireMonDetails } from '../wire';
import { evFact, Facts, natureFact, STAT_ROWS } from './Facts';
import { MonBanner } from './MonBanner';

/**
 * Lo que dibuja la tarjeta: la especie y el detalle (un `PartyMon` propio, o el `details` de un amigo). `ability` y
 * `moves` solo los traen los Pokémon propios y los rivales: no viajan por la sala.
 */
export type MonCard = WireMonDetails & { species: number; item?: number; ability?: number; moves?: readonly MonMove[] };

/** Los nombres de la app, para quien no pasa los de la ROM. */
const APP_NAMES = gameNames();

/** El IV más alto de una estadística. */
export const IV_MAX = 31;
/** Una stat base que llena su barra: la pasan muy pocas especies, y con el máximo real (255) casi todas serían cortas. */
const BASE_FULL = 180;

const sum = (s: StatSet) => STAT_ROWS.reduce((acc, { stat }) => acc + s[stat], 0);

export interface MonFactsProps {
  mon: MonCard;
  /** Lo que no se enseña (ver `MON_FIELDS`). Sin ella, todo. */
  hidden?: readonly MonField[];
  /** Cómo se llaman los movimientos y las habilidades (los de la ROM). Sin ella, los de la app. */
  names?: GameNames;
  /** Si lleva los puntos de esfuerzo que da su especie al derrotarla (los rivales y los salvajes, no los equipos). */
  evYield?: boolean;
}

/** Quién es, sobre los colores de sus tipos: la cabecera de la tarjeta, suelta (`MonSummary`) o fija (`PinnedCard`). */
export interface MonHeadProps {
  mon: MonCard;
  name: string;
  level: number;
  sprite: Sprite | null;
  hidden?: readonly MonField[];
}

export function MonHead({ mon, name, level, sprite, hidden }: MonHeadProps) {
  return (
    <MonBanner types={hidden?.includes('types') ? [] : speciesTypes(mon.species, mon.form)} sprite={sprite}>
      <p className="mon-card-title">{name}</p>
      <small>{[speciesName(mon.species), !hidden?.includes('level') && `Nv. ${level}`].filter(Boolean).join(', ')}</small>
    </MonBanner>
  );
}

/**
 * Tarjeta con el resumen de un Pokémon de un equipo (el propio o el de un amigo): quién es, con sus tipos, y sus datos
 * (`MonFacts`). `hidden` quita los que no se deben enseñar (ver `MON_FIELDS`). Todo el texto va como texto.
 */
export function MonSummary({ id, hint, name, level, sprite, ...facts }: { id: string; /** La línea de abajo: qué más se puede hacer. */ hint?: string } & MonHeadProps & MonFactsProps) {
  return (
    <div className="mon-card" role="tooltip" id={id}>
      <MonHead mon={facts.mon} name={name} level={level} sprite={sprite} hidden={facts.hidden} />
      <div className="mon-card-body">
        <MonFacts {...facts} />
        {hint && <p className="mon-card-hint">{hint}</p>}
      </div>
    </div>
  );
}

/** Lo de dentro de la tarjeta, sin su cabecera: también es la pestaña «Datos» de la fija (`PinnedCard`). */
export function MonFacts({ mon, hidden, names = APP_NAMES, evYield = false }: MonFactsProps) {
  const shows = (f: MonField) => !hidden?.includes(f);
  return (
    <>
      <Facts
        of={[
          shows('nature') ? natureFact(mon.nature) : ['Naturaleza', null],
          ['Habilidad', shows('ability') && !!mon.ability && names.ability(mon.ability)],
          ['Lleva', shows('item') && names.item(mon.item ?? 0)],
          evYield ? evFact(mon.species, mon.form) : ['Al derrotarlo', null],
        ]}
      />
      <StatTable mon={mon} hidden={hidden} />
      {shows('moves') && <MoveBoxes moves={mon.moves} names={names} />}
    </>
  );
}

/** Cada estadística con su valor, su stat base (también en una barra), su IV y su EV, y debajo los totales. */
export function StatTable({ mon, hidden }: Pick<MonFactsProps, 'mon' | 'hidden'>) {
  const shows = (f: MonField) => !hidden?.includes(f);
  const [stats, ivs, evs] = [shows('stats'), shows('ivs'), shows('evs')];
  if (!stats && !ivs && !evs) return null;
  const nature = shows('nature') ? natureInfo(mon.nature) : null;
  const rowClass = (stat: keyof StatSet) => (stat === nature?.up ? 'nat-up' : stat === nature?.down ? 'nat-down' : undefined);
  const base = baseStats(mon.species, mon.form);
  return (
    <table className="mon-card-table mono">
      <thead>
        <tr>
          <td />
          {stats && <th scope="col">Valor</th>}
          {stats && <th scope="col">Base</th>}
          {ivs && <th scope="col">IV</th>}
          {evs && <th scope="col">EV</th>}
        </tr>
      </thead>
      <tbody>
        {STAT_ROWS.map(({ stat, label }) => (
          <tr key={stat} className={rowClass(stat)}>
            <th scope="row">{label}</th>
            {stats && <td className="stat-value">{mon.stats[stat]}</td>}
            {stats && (
              <td className="stat-base">
                {base && <meter min={0} max={BASE_FULL} value={base[stat]} aria-hidden="true" />}
                <span>{base ? base[stat] : '—'}</span>
              </td>
            )}
            {ivs && <td className={mon.ivs[stat] === IV_MAX ? 'iv-best' : undefined}>{mon.ivs[stat]}</td>}
            {evs && <td className={mon.evs[stat] === 0 ? 'muted' : undefined}>{mon.evs[stat]}</td>}
          </tr>
        ))}
      </tbody>
      <tfoot>
        <tr>
          <th scope="row">Total</th>
          {stats && <td />}
          {stats && (
            <td className="stat-base">
              <span>{base ? baseStatsTotal(base) : '—'}</span>
            </td>
          )}
          {ivs && <td>{sum(mon.ivs)}</td>}
          {evs && <td>{sum(mon.evs)}</td>}
        </tr>
      </tfoot>
    </table>
  );
}

/** Los movimientos que tiene, en casillas de dos en dos: su nombre, los PP que le quedan y, con `more`, algo más debajo. */
export function MoveBoxes({ moves, names, more }: { moves?: readonly MonMove[]; names: GameNames; more?: (id: number) => ReactNode }) {
  if (!moves?.length) return null;
  return (
    <ul className="mon-moves" aria-label="Movimientos">
      {moves.map(({ id, pp }, i) => (
        <li key={i}>
          <span className="mon-move-name" title={names.move(id)}>
            {names.move(id)}
          </span>
          <span className="mon-move-pp">
            {pp} <small>PP</small>
          </span>
          {more?.(id)}
        </li>
      ))}
    </ul>
  );
}
