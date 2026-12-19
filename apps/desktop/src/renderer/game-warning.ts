// El aviso de arriba de la columna: solo cuando algo del juego cargado no va a funcionar, y por qué.
import type { EngineMatch, FeatureStatus } from '@ss-link/core';

const LEVEL: Record<string, string> = {
  none: 'Este juego no se reconoce: algunas funciones no van a estar.',
  code: 'Esta versión del juego no está comprobada: puede que algo no funcione bien.',
  prefix: 'Esta versión del juego no está comprobada: puede que algo no funcione bien.',
};

const sentence = (text: string) => (/[.!?…]$/.test(text) ? text : `${text}.`);

/**
 * Las líneas del aviso: primero lo del juego, luego cada funcionalidad que no está. Sin nada que decir, ninguna. `now`: lo
 * que dice ahora alguna que está, por su id: por qué en este juego no puede (los amigos en el mapa, ADR 0048), o null.
 */
export function gameWarnings({
  level,
  features,
  now = {},
}: {
  level: EngineMatch['level'] | null;
  features: FeatureStatus[];
  now?: Readonly<Record<string, string | null>>;
}): string[] {
  const game = LEVEL[level ?? 'none'];
  const missing = features.map((f) => {
    if (!f.available) return `${f.name}: ${f.reason ? sentence(f.reason) : 'no está disponible.'}`;
    const reason = now[f.id];
    return reason ? `${f.name}: ${sentence(reason)}` : null;
  });
  return [...(game ? [game] : []), ...missing.filter((m): m is string => m !== null)];
}
