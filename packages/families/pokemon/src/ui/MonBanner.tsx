import type { ReactNode } from 'react';
import type { MoveType, Sprite } from '../capabilities';
import { MonSprite } from './MonSprite';
import { TYPE_NAMES } from './TypeTag';

/**
 * La cabecera de la tarjeta de un Pokémon y de la ficha del salvaje: su icono al doble de tamaño y quién es (`children`) sobre
 * los colores de sus tipos, cada uno con su nombre. Sin `types` (ocultos, o de una especie sin datos), lisa.
 */
export function MonBanner({ types, sprite, children }: { types: readonly MoveType[]; sprite: Sprite | null; children: ReactNode }) {
  return (
    <header className={types.length ? 'mon-banner typed' : 'mon-banner'}>
      {types.map((t) => (
        <span key={t} className={`mon-banner-color type-${t}`} />
      ))}
      <MonSprite sprite={sprite} />
      <div className="mon-banner-who">{children}</div>
      {types.map((t) => (
        <span key={t} className="mon-banner-type">
          {TYPE_NAMES[t]}
        </span>
      ))}
    </header>
  );
}
