import type { LearnedMove } from '../capabilities';
import { hidesLearnset, type MonField } from '../mon-fields';
import { gameNames } from '../names';
import { evFact, Facts, natureFact, STAT_ROWS } from './Facts';
import { Fold } from './Fold';
import { IV_MAX, type MonFactsProps, MoveBoxes, StatTable } from './MonSummary';
import { type LearnsetChannel, MoveList, useLearnset } from './MoveList';
import { TypeTag } from './TypeTag';

const powerOf = ({ category, power }: LearnedMove) => (category === 'status' ? 'Estado' : `Pot. ${power ?? '—'}`);

/**
 * Los movimientos de un salvaje, con su tipo y su potencia: conoce los que su especie aprende por nivel, y de esos la ROM ya
 * dice los datos (ADR 0066). De uno que no esté en la lista, o si no se puede leer, solo el nombre y los PP.
 */
function WildMoves({ mon, learnsets, names }: Required<Pick<MonFactsProps, 'mon' | 'names'>> & { learnsets: LearnsetChannel }) {
  const learned = useLearnset(learnsets, mon.species, mon.form);
  const more = (id: number) => {
    const move = learned?.find((m) => m.id === id);
    if (move)
      return (
        <>
          <TypeTag type={move.type} />
          <span className="mon-move-power">{powerOf(move)}</span>
        </>
      );
    // Mientras llega la lista, su hueco: las casillas no crecen al llegar.
    return learned === undefined && <span className="mon-move-wait" />;
  };
  return <MoveBoxes moves={mon.moves} names={names} more={more} />;
}

/**
 * La ficha de un Pokémon siempre abierta en la columna (el salvaje en combate): lo que decide si merece la pena, a la vista
 * (movimientos, naturaleza, habilidad, IVs), y lo demás, plegado. `hidden` quita lo que no se debe enseñar.
 */
export function MonSheet({ mon, hidden = [], names = gameNames(), evYield: gives, level, learnsets }: { level: number; learnsets: LearnsetChannel } & MonFactsProps) {
  const shows = (f: MonField) => !hidden.includes(f);
  return (
    <>
      {shows('moves') && !!mon.moves?.length && <WildMoves mon={mon} learnsets={learnsets} names={names} />}
      <Facts
        of={[
          shows('nature') ? natureFact(mon.nature) : ['Naturaleza', null],
          ['Habilidad', shows('ability') && !!mon.ability && names.ability(mon.ability)],
          gives ? evFact(mon.species, mon.form, mon.generation) : ['Al derrotarlo', null],
        ]}
      />
      {shows('ivs') && (
        <ul className="iv-list" aria-label="IVs">
          {STAT_ROWS.map(({ stat, label }) => (
            <li key={stat}>
              <span>{label}</span>
              <meter min={0} max={IV_MAX} value={mon.ivs[stat]} aria-label={`IV de ${label}`} />
              <b>{mon.ivs[stat]}</b>
            </li>
          ))}
        </ul>
      )}
      {/* Con solo los IVs, la tabla repetiría lo de arriba. */}
      {(shows('stats') || shows('evs')) && (
        <Fold title="Todos los datos">
          <StatTable mon={mon} hidden={hidden} />
        </Fold>
      )}
      {!hidesLearnset(hidden) && (
        <Fold title="Movimientos que aprende">
          <MoveList key={`${mon.species}.${mon.form}`} channel={learnsets} species={mon.species} form={mon.form} level={level} names={names} />
        </Fold>
      )}
    </>
  );
}
