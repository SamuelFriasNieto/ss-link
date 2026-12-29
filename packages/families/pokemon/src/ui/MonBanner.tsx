import type { Locale } from '@ss-link/core';
import type { ReactNode } from 'react';
import type { MoveType, Sprite } from '../capabilities';
import { texts } from '../texts';
import { MonSprite } from './MonSprite';

/**
 * La cabecera de la tarjeta de un Pokémon y de la ficha del salvaje: su icono al doble de tamaño y quién es (`children`) sobre
 * los colores de sus tipos, cada uno con su nombre. Sin `types` (ocultos, o de una especie sin datos), lisa.
 */
export function MonBanner({ locale, types, sprite, children }: { locale: Locale; types: readonly MoveType[]; sprite: Sprite | null; children: ReactNode }) {
  return (
    <header className={types.length ? 'mon-banner typed' : 'mon-banner'}>
      {types.map((t) => (
        <span key={t} className={`mon-banner-color type-${t}`} />
      ))}
      <MonSprite sprite={sprite} />
      <div className="mon-banner-who">{children}</div>
      {types.map((t) => (
        <span key={t} className="mon-banner-type">
          {texts[locale].types[t]}
        </span>
      ))}
    </header>
  );
}
