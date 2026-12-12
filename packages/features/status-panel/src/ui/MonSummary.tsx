import { baseStats, baseStatsTotal, natureInfo, type PartyMon, type StatSet } from '@ss-link/family-pokemon';
import { StatBars } from './StatBars';
import { EV_MAX_STAT, IV_MAX, StatStar } from './StatStar';

/** Cómo se dibujan los IVs y los EVs en la tarjeta. */
export type ChartKind = 'star' | 'bars';

/** Las filas en el orden de la pantalla de datos del juego. */
const ROWS: readonly { stat: keyof StatSet; label: string }[] = [
  { stat: 'hp', label: 'PS' },
  { stat: 'atk', label: 'Ataque' },
  { stat: 'def', label: 'Defensa' },
  { stat: 'spa', label: 'At. Esp.' },
  { stat: 'spd', label: 'Def. Esp.' },
  { stat: 'spe', label: 'Velocidad' },
];

const sum = (s: StatSet) => ROWS.reduce((acc, { stat }) => acc + s[stat], 0);

const CHARTS: readonly { kind: ChartKind; label: string }[] = [
  { kind: 'star', label: 'Estrella' },
  { kind: 'bars', label: 'Barras' },
];

/**
 * Tarjeta con el resumen de un Pokémon del equipo: naturaleza, stats base, estadísticas, IVs y EVs, con los IVs y EVs
 * dibujados como dos estrellas o como barras. Como en el juego, la estadística que sube la naturaleza va en rojo y la
 * que baja en azul. Todo el texto va como texto.
 */
export function MonSummary({
  mon,
  id,
  chart,
  onChart,
}: {
  mon: PartyMon;
  id: string;
  chart: ChartKind;
  onChart: (kind: ChartKind) => void;
}) {
  const nature = natureInfo(mon.nature);
  const up = nature?.up ?? null;
  const down = nature?.down ?? null;
  const natureText = !nature ? 'Naturaleza desconocida' : `Naturaleza ${nature.name}${up ? '' : ' (neutra)'}`;
  const base = baseStats(mon.species, mon.form);
  const bars = chart === 'bars';
  return (
    <div className="mon-card" role="tooltip" id={id}>
      <p className="mon-card-nature">{natureText}</p>
      <div className="mon-card-body">
        {/* El interruptor va bajo la tabla, a la izquierda: así no se mueve al cambiar el ancho de las gráficas. */}
        <div className="mon-card-stats">
          <table className="mon-card-table mono">
            <thead>
              <tr>
                <th scope="col">Est.</th>
                <th scope="col">Base</th>
                <th scope="col">Valor</th>
                <th scope="col">IV</th>
                <th scope="col">EV</th>
                {bars && (
                  <th scope="col" className="bars-legend">
                    <span className="legend-iv">IV</span> · <span className="legend-ev">EV</span>
                  </th>
                )}
              </tr>
            </thead>
            <tbody>
              {ROWS.map(({ stat, label }) => (
                <tr key={stat} className={stat === up ? 'nat-up' : stat === down ? 'nat-down' : undefined}>
                  <th scope="row">{label}</th>
                  <td>{base ? base[stat] : '—'}</td>
                  <td>{mon.stats[stat]}</td>
                  <td>{mon.ivs[stat]}</td>
                  <td>{mon.evs[stat]}</td>
                  {bars && (
                    <td className="stat-bars">
                      <StatBars iv={mon.ivs[stat]} ev={mon.evs[stat]} />
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <th scope="row">Total</th>
                <td>{base ? baseStatsTotal(base) : '—'}</td>
                <td />
                <td>{sum(mon.ivs)}</td>
                <td>{sum(mon.evs)}</td>
                {bars && <td className="stat-bars" />}
              </tr>
            </tfoot>
          </table>
          <div className="chart-switch" role="group" aria-label="Gráfica de IVs y EVs">
            {CHARTS.map(({ kind, label }) => (
              <button key={kind} type="button" aria-pressed={chart === kind} onClick={() => onChart(kind)}>
                {label}
              </button>
            ))}
          </div>
        </div>
        {!bars && (
          <div className="mon-card-stars">
            <StatStar title="EVs" values={mon.evs} max={EV_MAX_STAT} up={up} down={down} />
            <StatStar title="IVs" values={mon.ivs} max={IV_MAX} up={up} down={down} />
          </div>
        )}
      </div>
    </div>
  );
}
