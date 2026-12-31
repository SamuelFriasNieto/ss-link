// El aviso de arriba de la columna: solo cuando algo del juego cargado no va a funcionar, y por qué.
import { COLON, type EngineMatch, type FeatureStatus, type Locale } from '@ss-link/core';
import { featureName, texts } from '../texts';

const sentence = (text: string) => (/[.!?…]$/.test(text) ? text : `${text}.`);

/**
 * Las líneas del aviso: primero lo del juego, luego cada funcionalidad que no está, junto a las que no están
 * por lo mismo. Sin nada que decir, ninguna. `now`: lo
 * que dice ahora alguna que está, por su id: por qué en este juego no puede (los amigos en el mapa, ADR 0048), o null.
 */
export function gameWarnings({
  level,
  features,
  now = {},
  locale,
}: {
  level: EngineMatch['level'] | null;
  features: FeatureStatus[];
  now?: Readonly<Record<string, string | null>>;
  locale: Locale;
}): string[] {
  const t = texts[locale].warning;
  const game = level === null ? t.unknownGame : level === 'exact' ? null : t.unverified;
  const missing = new Map<string, string[]>();
  for (const f of features) {
    const reason = f.available ? now[f.id] : (f.reason ?? t.unavailable);
    if (reason) missing.set(sentence(reason), [...(missing.get(sentence(reason)) ?? []), featureName(f, locale)]);
  }
  const list = new Intl.ListFormat(locale);
  return [...(game ? [game] : []), ...[...missing].map(([reason, names]) => list.format(names) + COLON[locale] + reason)];
}
