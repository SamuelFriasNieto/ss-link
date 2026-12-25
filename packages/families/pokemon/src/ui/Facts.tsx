import type { ReactNode } from 'react';
import { evYield, evYieldSentence } from '../ev-yield';
import type { Generation } from '../generation';
import type { StatSet } from '../mon';
import { natureInfo } from '../nature';

/** Las filas en el orden de la pantalla de datos del juego. */
export const STAT_ROWS: readonly { stat: keyof StatSet; label: string }[] = [
  { stat: 'hp', label: 'PS' },
  { stat: 'atk', label: 'Ataque' },
  { stat: 'def', label: 'Defensa' },
  { stat: 'spa', label: 'At. Esp.' },
  { stat: 'spd', label: 'Def. Esp.' },
  { stat: 'spe', label: 'Velocidad' },
];

type Fact = readonly [label: string, value: ReactNode];

/** Datos en líneas, el nombre a la izquierda y el valor a la derecha. Lo que no tiene valor no sale. */
export function Facts({ of }: { of: readonly Fact[] }) {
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
export function evFact(species: number, form = 0, generation?: Generation): readonly [string, string] {
  const evs = evYield(species, form, generation);
  return ['Al derrotarlo', evs ? evYieldSentence(evs) : ''];
}

/** La naturaleza, para `Facts`: como en el juego, en rojo la estadística que sube y en azul la que baja. */
export function natureFact(id: number): Fact {
  const nature = natureInfo(id);
  const labelOf = (stat: string | null) => STAT_ROWS.find((r) => r.stat === stat)?.label;
  return [
    'Naturaleza',
    nature ? (
      <>
        {nature.name}
        {nature.up ? (
          <small>
            <span className="nat-up">{` +${labelOf(nature.up)}`}</span> <span className="nat-down">{`−${labelOf(nature.down)}`}</span>
          </small>
        ) : (
          <small className="muted"> neutra</small>
        )}
      </>
    ) : (
      'Desconocida'
    ),
  ];
}
