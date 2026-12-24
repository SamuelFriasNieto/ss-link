import type { MoveType } from '../capabilities';

export const TYPE_NAMES: Record<MoveType, string> = {
  normal: 'Normal',
  fighting: 'Lucha',
  flying: 'Volador',
  poison: 'Veneno',
  ground: 'Tierra',
  rock: 'Roca',
  bug: 'Bicho',
  ghost: 'Fantasma',
  steel: 'Acero',
  unknown: '???',
  fire: 'Fuego',
  water: 'Agua',
  grass: 'Planta',
  electric: 'Eléctrico',
  psychic: 'Psíquico',
  ice: 'Hielo',
  dragon: 'Dragón',
  dark: 'Siniestro',
};

/** El nombre de un tipo sobre su color: igual en un movimiento que en un Pokémon. */
export function TypeTag({ type }: { type: MoveType }) {
  return <span className={`type-tag type-${type}`}>{TYPE_NAMES[type]}</span>;
}

/** Los tipos de un Pokémon (`speciesTypes`), en una línea. Sin ninguno queda el hueco vacío, para no descolocar una rejilla. */
export function TypeTags({ types }: { types: readonly MoveType[] }) {
  return (
    <span className="type-tags">
      {types.map((t) => (
        <TypeTag key={t} type={t} />
      ))}
    </span>
  );
}
