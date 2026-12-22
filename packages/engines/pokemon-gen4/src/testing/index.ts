export * from './commands';
export * from './bag';
export { arriveAt } from './arrive';
export { freeProbe } from './free-memory';
export { dataForMatch, isComplete } from '../game';
export { watchField } from '../overworld/field-watch';
export { installInteraction } from '../overworld/interaction';
export { createOverworld } from '../overworld/overworld';
export * from './map';
export * from './scenes';
import type { EngineMatch } from '@ss-link/core';
import { hgss } from '../games/hgss/testing';
import { pt } from '../games/pt/testing';
import type { TestData } from './data';

const programs = new Map<string, TestData>([['heart-gold', hgss], ['soul-silver', hgss], ['platinum', pt]]);
export function testData(match: EngineMatch) {
  const data = programs.get(match.gameId);
  if (!data) throw new Error('No hay datos de prueba para ' + match.label);
  return data;
}
export * from './team';
export type { TestData } from './data';
export * from './save-diff';
