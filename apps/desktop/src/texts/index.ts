import type { EngineGame, EngineMatch, FeatureStatus, Locale, PeerHello } from '@ss-link/core';
import { en } from './en';
import { es, type Texts } from './es';
import { fr } from './fr';
import { ptBR } from './pt-BR';

export type { Texts };

export const texts: Record<Locale, Texts> = { es, en, 'pt-BR': ptBR, fr };

/** Un texto por una clave que solo se sabe en marcha: undefined si no hay. */
export const lookup = (of: Readonly<Record<string, string>>, key: string): string | undefined => (Object.hasOwn(of, key) ? of[key] : undefined);

/** Cómo se llama una funcionalidad para el jugador (ADR 0075); si le faltara el nombre, el de su plugin. */
export const featureName = (f: Pick<FeatureStatus, 'id' | 'name'>, locale: Locale): string => lookup(texts[locale].features, f.id) ?? f.name;

/** Cómo se llama un juego, por su id; si no lo conoce esta app, como lo llame su motor. */
export const gameName = (g: Pick<EngineGame, 'id' | 'name'>, locale: Locale): string => lookup(texts[locale].games, g.id) ?? g.name;

/**
 * Cómo se llama la versión de un juego, por su id. El de un amigo llega en su anuncio, con `label` en español (ADR 0075):
 * solo se enseña si esta app no conoce la versión. De una ROM sin datos llega el nombre del juego y su código («Pokémon
 * Platino (CPUF)»): el nombre sale en este idioma.
 */
export function versionName({ versionId, label }: Pick<PeerHello, 'versionId' | 'label'>, locale: Locale): string {
  if (versionId !== null) return lookup(texts[locale].versions, versionId) ?? label;
  const game = Object.entries(texts.es.games).find(([, name]) => label.startsWith(`${name} (`));
  return game ? gameName({ id: game[0], name: game[1] }, locale) + label.slice(game[1].length) : label;
}

export interface NamedSession {
  level: EngineMatch['level'] | null;
  gameId: string | null;
  gameCode: string;
  label: string;
  hello: Pick<PeerHello, 'versionId'>;
}

/** Cómo se llama el juego abierto, según cómo lo haya reconocido su motor (ADR 0008). */
export function sessionName({ level, gameId, gameCode, label, hello }: NamedSession, locale: Locale): string {
  const game = gameId === null ? undefined : lookup(texts[locale].games, gameId);
  if (level === 'prefix' && game !== undefined) return `${game} (${gameCode})`;
  const name = hello.versionId === null ? undefined : lookup(texts[locale].versions, hello.versionId);
  if (name === undefined) return label;
  return level === 'code' ? texts[locale].unverifiedVersion(name) : name;
}
