import type { ComponentProps, ReactNode } from 'react';
import { baseStats, baseStatsTotal } from '../gen4/base-stats';
import { evYield as evYieldOf, evYieldText } from '../gen4/ev-yield';
import type { MonMove, StatSet } from '../gen4/pk4';
import type { MonField } from '../mon-fields';
import { type GameNames, gameNames } from '../names';
import { natureInfo } from '../nature';
import type { WireMonDetails } from '../wire';
import { StatBars } from './StatBars';
import { EV_MAX_STAT, IV_MAX, StatStar } from './StatStar';

/**
 * Lo que dibuja la tarjeta: la especie y el detalle (un `PartyMon` propio, o el `details` de un amigo). `ability` y
 * `moves` solo los traen los Pokémon propios y los rivales: no viajan por la sala.
 */
export type MonCard = WireMonDetails & { species: number; ability?: number; moves?: readonly MonMove[] };

/** Los nombres de la app, para quien no pasa los de la ROM. */
const APP_NAMES = gameNames();

/** Cómo se dibujan los IVs y los EVs en la tarjeta. */
export type ChartKind = 'star' | 'bars';

/**
 * Dónde van las gráficas: al lado de la tabla (`beside`, la tarjeta flotante de las listas, que tiene sitio) o debajo
 * (`inline`, la ficha del salvaje, que puede ir en una tarjeta estrecha).
 */
export type CardLayout = 'beside' | 'inline';

/** Las filas en el orden de la pantalla de datos del juego. */
export const STAT_ROWS: readonly { stat: keyof StatSet; label: string }[] = [
  { stat: 'hp', label: 'PS' },
  { stat: 'atk', label: 'Ataque' },
  { stat: 'def', label: 'Defensa' },
  { stat: 'spa', label: 'At. Esp.' },
  { stat: 'spd', label: 'Def. Esp.' },
  { stat: 'spe', label: 'Velocidad' },
];

const sum = (s: StatSet) => STAT_ROWS.reduce((acc, { stat }) => acc + s[stat], 0);

/** Los botones son iconos para que el interruptor quepa encima de las columnas IV y EV sin ensancharlas. */
const CHARTS: readonly { kind: ChartKind; label: string; icon: ReactNode }[] = [
  {
    kind: 'star',
    label: 'Estrella',
    icon: <polygon points="6,0.5 7.6,4.2 11.5,4.5 8.5,7.1 9.4,11 6,8.9 2.6,11 3.5,7.1 0.5,4.5 4.4,4.2" />,
  },
  {
    kind: 'bars',
    label: 'Barras',
    icon: (
      <>
        <rect x="0.5" y="1" width="11" height="2.4" rx="1" />
        <rect x="0.5" y="4.8" width="7" height="2.4" rx="1" />
        <rect x="0.5" y="8.6" width="9" height="2.4" rx="1" />
      </>
    ),
  },
];

/** La leyenda de las barras: «IV · EV», o solo la que se ve. */
function BarsLegend({ iv, ev }: { iv: boolean; ev: boolean }) {
  return (
    <>
      {iv && <span className="legend-iv">IV</span>}
      {iv && ev && ' · '}
      {ev && <span className="legend-ev">EV</span>}
    </>
  );
}

/**
 * Tarjeta con el resumen de un Pokémon de un equipo (el propio o el de un amigo): naturaleza, stats base,
 * estadísticas, IVs y EVs, con los IVs y EVs dibujados como dos estrellas o como barras, y sus movimientos con los PP.
 * Como en el juego, la estadística que sube la naturaleza va en rojo y la que baja en azul. `hidden` quita los datos
 * que no se deben enseñar (ver `MON_FIELDS`). Todo el texto va como texto.
 */
export function MonSummary({ title, id, hint, ...facts }: {
  /** La línea de arriba: quién es. Sin ella, ya lo dice quien la enseña. */
  title?: string;
  id: string;
  /** La línea de abajo: qué más se puede hacer. */
  hint?: string;
} & ComponentProps<typeof MonFacts>) {
  return (
    <div className="mon-card" role="tooltip" id={id}>
      {title && <p className="mon-card-title">{title}</p>}
      <MonFacts {...facts} />
      {hint && <p className="mon-card-hint">{hint}</p>}
    </div>
  );
}

/** Lo de dentro de la tarjeta, sin su marco: también es la pestaña «Datos» de la fija (`PinnedCard`). */
export function MonFacts({
  mon,
  chart,
  onChart,
  layout = 'beside',
  hidden,
  names = APP_NAMES,
  evYield = false,
}: {
  mon: MonCard;
  chart: ChartKind;
  onChart: (kind: ChartKind) => void;
  layout?: CardLayout;
  /** Lo que no se enseña (ver `MON_FIELDS`). Sin ella, todo. */
  hidden?: readonly MonField[];
  /** Cómo se llaman los movimientos y las habilidades (los de la ROM). Sin ella, los de la app. */
  names?: GameNames;
  /** Si lleva los puntos de esfuerzo que da su especie al derrotarla (los rivales y los salvajes, no los equipos). */
  evYield?: boolean;
}) {
  const evs = evYield ? evYieldOf(mon.species, mon.form) : null;
  const evText = evs ? evYieldText(evs) : '';
  const shows = (f: MonField) => !hidden?.includes(f);
  const [showStats, showIvs, showEvs] = [shows('stats'), shows('ivs'), shows('evs')];
  const showNature = shows('nature');
  const nature = showNature ? natureInfo(mon.nature) : null;
  const up = nature?.up ?? null;
  const down = nature?.down ?? null;
  const natureText = !showNature ? null : !nature ? 'Naturaleza desconocida' : `Naturaleza ${nature.name}${up ? '' : ' (neutra)'}`;
  const charts = showIvs || showEvs;
  const table = showStats || charts;
  // Sin Base y Valor, en la fila de la tabla solo tendría la columna de los nombres, y la ensancharía: entonces va en su
  // propia línea, sobre la tabla (y así también se ve cuando no hay tabla).
  const natureInTable = showStats ? natureText : null;
  // Columnas a la izquierda del interruptor (Est., y Base y Valor si se ven) y debajo de él (IV y EV, las que se vean).
  const left = 1 + (showStats ? 2 : 0);
  const right = (showIvs ? 1 : 0) + (showEvs ? 1 : 0);
  const rowClass = (stat: keyof StatSet) => (stat === up ? 'nat-up' : stat === down ? 'nat-down' : undefined);
  const base = baseStats(mon.species, mon.form);
  const bars = chart === 'bars';
  // Las columnas de las gráficas solo van en la tabla cuando están a su lado.
  const side = layout === 'beside';
  const sideBars = side && bars && charts;
  const sideStars = side && !bars && charts;
  return (
    <>
      {shows('ability') && mon.ability !== undefined && mon.ability > 0 && (
        <p className="mon-card-ability">Habilidad {names.ability(mon.ability)}</p>
      )}
      {evText && <p className="mon-card-ev-yield">{`PE al derrotarlo: ${evText}`}</p>}
      {natureText && !natureInTable && <p className="mon-card-nature">{natureText}</p>}
      {table && (
        <div className="mon-card-body">
          <table className="mon-card-table mono">
            <thead>
              {/* La naturaleza y, encima de IV y EV, el interruptor: lo de su izquierda no cambia, así que no se mueve. */}
              {(natureInTable || charts) && (
                <tr className="chart-row">
                  <td colSpan={left} className="mon-card-nature">
                    {natureInTable}
                  </td>
                  {charts && (
                    <th colSpan={right}>
                      <div className="chart-switch" role="group" aria-label="Gráfica de IVs y EVs">
                        {CHARTS.map(({ kind, label, icon }) => (
                          <button
                            key={kind}
                            type="button"
                            aria-label={label}
                            title={label}
                            aria-pressed={chart === kind}
                            onClick={() => onChart(kind)}
                          >
                            <svg viewBox="0 0 12 12" width="12" height="12" aria-hidden="true">
                              {icon}
                            </svg>
                          </button>
                        ))}
                      </div>
                    </th>
                  )}
                  {sideBars && <td />}
                  {sideStars && <td colSpan={right} />}
                </tr>
              )}
              <tr>
                <th scope="col">Est.</th>
                {showStats && <th scope="col">Base</th>}
                {showStats && <th scope="col">Valor</th>}
                {showIvs && <th scope="col">IV</th>}
                {showEvs && <th scope="col">EV</th>}
                {sideBars && (
                  <th scope="col" className="bars-legend">
                    <BarsLegend iv={showIvs} ev={showEvs} />
                  </th>
                )}
                {sideStars && (
                  <>
                    {showEvs && (
                      <th scope="col" className="star-title">
                        EVs
                      </th>
                    )}
                    {showIvs && (
                      <th scope="col" className="star-title">
                        IVs
                      </th>
                    )}
                  </>
                )}
              </tr>
            </thead>
            <tbody>
              {STAT_ROWS.map(({ stat, label }, i) => (
                <tr key={stat} className={rowClass(stat)}>
                  <th scope="row">{label}</th>
                  {showStats && <td>{base ? base[stat] : '—'}</td>}
                  {showStats && <td>{mon.stats[stat]}</td>}
                  {showIvs && <td>{mon.ivs[stat]}</td>}
                  {showEvs && <td>{mon.evs[stat]}</td>}
                  {sideBars && (
                    <td className="stat-bars">
                      <StatBars iv={showIvs ? mon.ivs[stat] : undefined} ev={showEvs ? mon.evs[stat] : undefined} />
                    </td>
                  )}
                  {/* Las estrellas ocupan las filas de las estadísticas, la misma franja que las barras. */}
                  {sideStars && i === 0 && (
                    <>
                      {showEvs && (
                        <td rowSpan={STAT_ROWS.length} className="chart-cell">
                          <StatStar title="EVs" values={mon.evs} max={EV_MAX_STAT} up={up} down={down} />
                        </td>
                      )}
                      {showIvs && (
                        <td rowSpan={STAT_ROWS.length} className="chart-cell">
                          <StatStar title="IVs" values={mon.ivs} max={IV_MAX} up={up} down={down} />
                        </td>
                      )}
                    </>
                  )}
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <th scope="row">Total</th>
                {showStats && <td>{base ? baseStatsTotal(base) : '—'}</td>}
                {showStats && <td />}
                {showIvs && <td>{sum(mon.ivs)}</td>}
                {showEvs && <td>{sum(mon.evs)}</td>}
                {sideBars && <td className="stat-bars" />}
                {sideStars && <td colSpan={right} className="chart-cell" />}
              </tr>
            </tfoot>
          </table>
        </div>
      )}
      {!side && charts && (
        <div className="mon-card-charts">
          {bars ? (
            <table className="mon-card-bars mono">
              <thead>
                <tr>
                  <td />
                  <th scope="col" className="bars-legend">
                    <BarsLegend iv={showIvs} ev={showEvs} />
                  </th>
                </tr>
              </thead>
              <tbody>
                {STAT_ROWS.map(({ stat, label }) => (
                  <tr key={stat} className={rowClass(stat)}>
                    <th scope="row">{label}</th>
                    <td className="stat-bars">
                      <StatBars iv={showIvs ? mon.ivs[stat] : undefined} ev={showEvs ? mon.evs[stat] : undefined} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <>
              {showEvs && (
                <figure className="mon-card-star">
                  <figcaption>EVs</figcaption>
                  <StatStar title="EVs" values={mon.evs} max={EV_MAX_STAT} up={up} down={down} />
                </figure>
              )}
              {showIvs && (
                <figure className="mon-card-star">
                  <figcaption>IVs</figcaption>
                  <StatStar title="IVs" values={mon.ivs} max={IV_MAX} up={up} down={down} />
                </figure>
              )}
            </>
          )}
        </div>
      )}
      {shows('moves') && mon.moves && mon.moves.length > 0 && (
        <ul className="mon-card-moves" aria-label="Movimientos">
          {mon.moves.map(({ id, pp }, i) => (
            <li key={i}>
              <span>{names.move(id)}</span> <span className="mono">{`PP ${pp}`}</span>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
