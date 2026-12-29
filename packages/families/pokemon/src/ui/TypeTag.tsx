import type { Locale } from '@ss-link/core';
import type { MoveType } from '../capabilities';
import { texts } from '../texts';

/** El nombre de un tipo sobre su color: igual en un movimiento que en un Pokémon. */
export function TypeTag({ type, locale }: { type: MoveType; locale: Locale }) {
  return <span className={`type-tag type-${type}`}>{texts[locale].types[type]}</span>;
}

/** Los tipos de un Pokémon (`speciesTypes`), en una línea. Sin ninguno queda el hueco vacío, para no descolocar una rejilla. */
export function TypeTags({ types, locale }: { types: readonly MoveType[]; locale: Locale }) {
  return (
    <span className="type-tags">
      {types.map((t) => (
        <TypeTag key={t} type={t} locale={locale} />
      ))}
    </span>
  );
}
