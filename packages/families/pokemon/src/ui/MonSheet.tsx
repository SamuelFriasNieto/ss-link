import type { ComponentProps, ReactNode } from 'react';
import { evYield, evYieldSentence } from '../gen4/ev-yield';
import { hidesLearnset, type MonField } from '../mon-fields';
import { gameNames } from '../names';
import { natureInfo } from '../nature';
import { Fold } from './Fold';
import { MonFacts, STAT_ROWS } from './MonSummary';
import { type LearnsetChannel, MoveList } from './MoveList';
import { IV_MAX } from './StatStar';

/** Datos en líneas, el nombre a la izquierda y el valor a la derecha. Lo que no tiene valor no sale. */
export function Facts({ of }: { of: readonly (readonly [label: string, value: ReactNode])[] }) {
  const known = of.filter(([, value]) => value);
  if (known.length === 0) return null;
  return (
    <dl className="facts">
      {known.map(([label, value]) => (
        <div key={label} className="fact">
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Los puntos de esfuerzo que da una especie, para `Facts`. */
export function evFact(species: number, form = 0): readonly [string, string] {
  const evs = evYield(species, form);
  return ['Al derrotarlo', evs ? evYieldSentence(evs) : ''];
}

/**
 * La ficha de un Pokémon siempre abierta en la columna (el salvaje en combate): lo que decide si merece la pena, a la vista
 * (naturaleza, habilidad, movimientos, IVs), y lo demás, plegado. `hidden` quita lo que no se debe enseñar.
 */
export function MonSheet({ level, learnsets, ...facts }: { level: number; learnsets: LearnsetChannel } & ComponentProps<typeof MonFacts>) {
  const { mon, hidden = [], names = gameNames(), evYield: gives } = facts;
  const shows = (f: MonField) => !hidden.includes(f);
  const nature = natureInfo(mon.nature);
  const labelOf = (stat: string | null | undefined) => STAT_ROWS.find((r) => r.stat === stat)?.label;
  return (
    <>
      <Facts
        of={[
          [
            'Naturaleza',
            shows('nature') &&
              (nature ? (
                <>
                  {nature.name}
                  {nature.up && (
                    <small>
                      <span className="nat-up">{` +${labelOf(nature.up)}`}</span> <span className="nat-down">{`−${labelOf(nature.down)}`}</span>
                    </small>
                  )}
                </>
              ) : (
                'Desconocida'
              )),
          ],
          ['Habilidad', shows('ability') && !!mon.ability && names.ability(mon.ability)],
          ['Movimientos', shows('moves') && mon.moves?.map(({ id }) => names.move(id)).join(', ')],
          gives ? evFact(mon.species, mon.form) : ['Al derrotarlo', ''],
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
      {(['stats', 'ivs', 'evs'] as const).some(shows) && (
        <Fold title="Todos los datos">
          {/* La habilidad y los puntos de esfuerzo ya están arriba; los movimientos se repiten por sus PP. */}
          <MonFacts {...facts} layout="inline" hidden={[...hidden, 'ability']} evYield={false} />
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
