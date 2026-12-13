// El aviso de arriba de la columna: solo cuando algo del juego cargado no va a funcionar, y por qué.
import type { EngineMatch, FeatureStatus } from '@ss-link/core';

const LEVEL: Record<string, string> = {
  none: 'Este juego no se reconoce: algunas funciones no van a estar.',
  code: 'Esta versión del juego no está comprobada: puede que algo no funcione bien.',
  prefix: 'Esta versión del juego no está comprobada: puede que algo no funcione bien.',
};

const sentence = (text: string) => (/[.!?…]$/.test(text) ? text : `${text}.`);

/** Las líneas del aviso: primero lo del juego, luego cada funcionalidad que no está. Sin nada que decir, ninguna. */
export function gameWarnings({ level, features }: { level: EngineMatch['level'] | null; features: FeatureStatus[] }): string[] {
  const game = LEVEL[level ?? 'none'];
  const missing = features.filter((f) => !f.available).map((f) => `${f.name}: ${f.reason ? sentence(f.reason) : 'no está disponible.'}`);
  return [...(game ? [game] : []), ...missing];
}
