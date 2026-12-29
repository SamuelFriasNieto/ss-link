import type { Locale } from '@ss-link/core';
import type { ReactNode } from 'react';
import { evYield, evYieldSentence } from '../ev-yield';
import type { Generation } from '../generation';
import { natureInfo } from '../nature';
import { texts } from '../texts';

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
export function evFact(locale: Locale, species: number, form = 0, generation?: Generation): readonly [string, string] {
  const evs = evYield(species, form, generation);
  return [texts[locale].facts.evYield, evs ? evYieldSentence(evs, locale) : ''];
}

/** La naturaleza, para `Facts`: como en el juego, en rojo la estadística que sube y en azul la que baja. */
export function natureFact(locale: Locale, id: number): Fact {
  const t = texts[locale];
  const nature = natureInfo(id, locale);
  return [
    t.facts.nature,
    nature ? (
      <>
        {nature.name}
        {nature.up && nature.down ? (
          <small>
            <span className="nat-up">{` +${t.stats[nature.up]}`}</span> <span className="nat-down">{`−${t.stats[nature.down]}`}</span>
          </small>
        ) : (
          <small className="muted">{` ${t.neutralNature}`}</small>
        )}
      </>
    ) : (
      t.unknownNature
    ),
  ];
}
