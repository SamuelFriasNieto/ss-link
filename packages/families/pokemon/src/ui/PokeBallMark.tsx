import type { Locale } from '@ss-link/core';
import { texts } from '../texts';

/** Qué dice la Pokédex de una especie (ADR 0061). */
export type DexState = 'caught' | 'seen';

/**
 * Una Poké Ball pequeña junto a una especie: llena si está capturada, hueca si solo se ha visto. Los colores son de la
 * app (`.dex-mark`, `.dex-caught`, `.dex-seen` en `style.css`): sin `style` (CSP) y con el tema claro u oscuro.
 */
export function PokeBallMark({ dex, locale }: { dex: DexState; locale: Locale }) {
  const label = texts[locale].dex[dex];
  return (
    <svg className={`dex-mark dex-${dex}`} viewBox="0 0 16 16" width="12" height="12" role="img" aria-label={label}>
      <title>{label}</title>
      <path className="dex-top" d="M1.5 8a6.5 6.5 0 0 1 13 0z" />
      <path className="dex-bottom" d="M1.5 8a6.5 6.5 0 0 0 13 0z" />
      <path className="dex-line" d="M1.5 8h13" />
      <circle className="dex-button" cx="8" cy="8" r="2.2" />
    </svg>
  );
}
