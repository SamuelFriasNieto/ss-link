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
