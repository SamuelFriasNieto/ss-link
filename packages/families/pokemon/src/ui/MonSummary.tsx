import type { Locale } from '@ss-link/core';
import type { ReactNode } from 'react';
import type { Sprite } from '../capabilities';
import { baseStats, baseStatsTotal } from '../base-stats';
import type { MarkedGeneration } from '../generation';
import { type MonMove, STAT_ORDER, type StatSet } from '../mon';
import { speciesTypes } from '../types';
import type { MonField } from '../mon-fields';
import { type GameNames, gameNames } from '../names';
import { natureInfo } from '../nature';
import { speciesName } from '../species';
import { texts } from '../texts';
import type { WireMonDetails } from '../wire';
import { evFact, Facts, natureFact } from './Facts';
import { MonBanner } from './MonBanner';

/**
 * Lo que dibuja la tarjeta: la especie y el detalle (un `PartyMon` propio, o el `details` de un amigo). `moves`
 * solo los traen los Pokémon propios y los rivales: no viajan por la sala.
 */
export type MonCard = WireMonDetails & { generation?: MarkedGeneration; species: number; item?: number; moves?: readonly MonMove[] };

/** Los nombres de la app, para quien no pasa los de la ROM. */
const APP_NAMES = gameNames();

/** El IV más alto de una estadística. */
export const IV_MAX = 31;

const sum = (s: StatSet) => STAT_ORDER.reduce((acc, stat) => acc + s[stat], 0);

export interface MonFactsProps {
  locale: Locale;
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
  locale: Locale;
  mon: MonCard;
  name: string;
  level: number;
  sprite: Sprite | null;
  hidden?: readonly MonField[];
}

export function MonHead({ locale, mon, name, level, sprite, hidden }: MonHeadProps) {
  return (
    <MonBanner locale={locale} types={hidden?.includes('types') ? [] : speciesTypes(mon.species, mon.form, mon.generation)} sprite={sprite}>
      <p className="mon-card-title">{name}</p>
      <small>{[speciesName(mon.species), !hidden?.includes('level') && texts[locale].level(level)].filter(Boolean).join(', ')}</small>
    </MonBanner>
  );
}

/**
 * Tarjeta con el resumen de un Pokémon de un equipo (el propio o el de un amigo): quién es, con sus tipos, y sus datos
 * (`MonFacts`). `hidden` quita los que no se deben enseñar (ver `MON_FIELDS`). Todo el texto va como texto.
 */
export function MonSummary({
  id,
  hint,
  name,
  level,
  sprite,
  ...facts
}: { id: string; /** La línea de abajo: qué más se puede hacer. */ hint?: string } & MonHeadProps & MonFactsProps) {
  return (
    <div className="mon-card" role="tooltip" id={id}>
      <MonHead locale={facts.locale} mon={facts.mon} name={name} level={level} sprite={sprite} hidden={facts.hidden} />
      <div className="mon-card-body">
        <MonFacts {...facts} />
        {hint && <p className="mon-card-hint">{hint}</p>}
      </div>
    </div>
  );
}

/** Lo de dentro de la tarjeta, sin su cabecera: también es la pestaña «Datos» de la fija (`PinnedCard`). */
export function MonFacts({ locale, mon, hidden, names = APP_NAMES, evYield = false }: MonFactsProps) {
  const t = texts[locale].facts;
  const shows = (f: MonField) => !hidden?.includes(f);
  return (
    <>
      <Facts
        of={[
          shows('nature') ? natureFact(locale, mon.nature) : [t.nature, null],
          [t.ability, shows('ability') && !!mon.ability && names.ability(mon.ability)],
          [t.holds, shows('item') && names.item(mon.item ?? 0, mon.generation ?? 4)],
          evYield ? evFact(locale, mon.species, mon.form, mon.generation) : [t.evYield, null],
        ]}
      />
      <StatTable locale={locale} mon={mon} hidden={hidden} />
      {shows('moves') && <MoveBoxes locale={locale} moves={mon.moves} names={names} />}
    </>
  );
}

/** Cada estadística con su valor, su stat base (también en una barra), su IV y su EV, y debajo los totales. */
export function StatTable({ locale, mon, hidden }: Pick<MonFactsProps, 'locale' | 'mon' | 'hidden'>) {
  const shows = (f: MonField) => !hidden?.includes(f);
  const t = texts[locale];
  const [stats, ivs, evs] = [shows('stats'), shows('ivs'), shows('evs')];
  if (!stats && !ivs && !evs) return null;
  const nature = shows('nature') ? natureInfo(mon.nature, locale) : null;
  const rowClass = (stat: keyof StatSet) => (stat === nature?.up ? 'nat-up' : stat === nature?.down ? 'nat-down' : undefined);
  const base = baseStats(mon.species, mon.form, mon.generation);
  return (
    <table className="mon-card-table mono">
      <thead>
        <tr>
          <td />
          {stats && <th scope="col">{t.statTable.value}</th>}
          {stats && <th scope="col">{t.statTable.base}</th>}
          {ivs && <th scope="col">{t.statTable.iv}</th>}
          {evs && <th scope="col">{t.statTable.ev}</th>}
        </tr>
      </thead>
      <tbody>
        {STAT_ORDER.map((stat) => (
          <tr key={stat} className={rowClass(stat)}>
            <th scope="row">{t.stats[stat]}</th>
            {stats && <td className="stat-value">{mon.stats[stat]}</td>}
            {stats && <td className="stat-base">{base ? base[stat] : '—'}</td>}
            {ivs && (
              <td className={mon.ivs[stat] === IV_MAX ? 'stat-iv iv-best' : 'stat-iv'}>
                <meter min={0} max={IV_MAX} value={mon.ivs[stat]} aria-hidden="true" />
                <span>{mon.ivs[stat]}</span>
              </td>
            )}
            {evs && <td className={mon.evs[stat] === 0 ? 'muted' : undefined}>{mon.evs[stat]}</td>}
          </tr>
        ))}
      </tbody>
      <tfoot>
        <tr>
          <th scope="row">{t.total}</th>
          {stats && <td />}
          {stats && <td className="stat-base">{base ? baseStatsTotal(base) : '—'}</td>}
          {ivs && <td>{sum(mon.ivs)}</td>}
          {evs && <td>{sum(mon.evs)}</td>}
        </tr>
      </tfoot>
    </table>
  );
}

/** Los movimientos que tiene, en casillas de dos en dos: su nombre, los PP que le quedan y, con `more`, algo más debajo. */
export function MoveBoxes({ locale, moves, names, more }: { locale: Locale; moves?: readonly MonMove[]; names: GameNames; more?: (id: number) => ReactNode }) {
  const t = texts[locale].moves;
  if (!moves?.length) return null;
  return (
    <ul className="mon-moves" aria-label={t.label}>
      {moves.map(({ id, pp }, i) => (
        <li key={i}>
          <span className="mon-move-name" title={names.move(id)}>
            {names.move(id)}
          </span>
          <span className="mon-move-pp">
            {pp} <small>{t.detail.pp}</small>
          </span>
          {more?.(id)}
        </li>
      ))}
    </ul>
  );
}
