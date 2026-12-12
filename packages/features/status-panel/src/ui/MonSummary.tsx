import { natureInfo, type PartyMon, type StatSet } from '@ss-link/family-pokemon';
import { EvStar } from './EvStar';

/** Las filas en el orden de la pantalla de datos del juego. */
const ROWS: readonly { stat: keyof StatSet; label: string }[] = [
  { stat: 'hp', label: 'PS' },
  { stat: 'atk', label: 'Ataque' },
  { stat: 'def', label: 'Defensa' },
  { stat: 'spa', label: 'At. Esp.' },
  { stat: 'spd', label: 'Def. Esp.' },
  { stat: 'spe', label: 'Velocidad' },
];

/**
 * Tarjeta con el resumen de un Pokémon del equipo: naturaleza, estadísticas, IVs y la estrella de EVs. Como en el
 * juego, la estadística que sube la naturaleza va en rojo y la que baja en azul. Todo el texto va como texto.
 */
export function MonSummary({ mon, id }: { mon: PartyMon; id: string }) {
  const nature = natureInfo(mon.nature);
  const up = nature?.up ?? null;
  const down = nature?.down ?? null;
  const natureText = !nature ? 'Naturaleza desconocida' : `Naturaleza ${nature.name}${up ? '' : ' (neutra)'}`;
  return (
    <div className="mon-card" role="tooltip" id={id}>
      <p className="mon-card-nature">{natureText}</p>
      <div className="mon-card-body">
        <table className="mon-card-table mono">
          <thead>
            <tr>
              <th scope="col">Est.</th>
              <th scope="col">Valor</th>
              <th scope="col">IV</th>
              <th scope="col">EV</th>
            </tr>
          </thead>
          <tbody>
            {ROWS.map(({ stat, label }) => (
              <tr key={stat} className={stat === up ? 'nat-up' : stat === down ? 'nat-down' : undefined}>
                <th scope="row">{label}</th>
                <td>{mon.stats[stat]}</td>
                <td>{mon.ivs[stat]}</td>
                <td>{mon.evs[stat]}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <EvStar evs={mon.evs} up={up} down={down} />
      </div>
    </div>
  );
}
