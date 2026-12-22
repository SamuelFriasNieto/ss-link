export * from './commands';
export * from './bag';
export { BATTLE_CONTEXT } from '../battle';
export { watchField } from '../overworld/field-watch';
export { installInteraction } from '../overworld/interaction';
export { createOverworld } from '../overworld/overworld';
export * from './map';
export * from './scenes';
import type { EngineMatch } from '@ss-link/core';
import { hgss } from '../games/hgss/testing';

const programs = new Map([['heart-gold', hgss], ['soul-silver', hgss]]);
export function testData(match: EngineMatch) {
  const data = programs.get(match.gameId);
  if (!data) throw new Error('No hay datos de prueba para ' + match.label);
  return data;
}
export * from './team';
export type { TestData } from './data';
