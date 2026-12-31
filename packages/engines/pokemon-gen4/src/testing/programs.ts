import type { EngineMatch } from '@ss-link/core';
import { dp } from '../games/dp/testing';
import { hgss } from '../games/hgss/testing';
import { pt } from '../games/pt/testing';
import type { TestData } from './data';

const programs = new Map<string, TestData>([
  ['heart-gold', hgss],
  ['soul-silver', hgss],
  ['platinum', pt],
  ['diamond', dp],
  ['pearl', dp],
]);
export function testData(match: EngineMatch) {
  const data = programs.get(match.gameId);
  if (!data) throw new Error('No hay datos de prueba para ' + match.label);
  return data;
}

/** Cuántos mapas tiene el juego, y unos cuantos de muestra. */
export function mapSamples(match: EngineMatch): { maps: number; samples: number[] } {
  const { maps, samples } = testData(match);
  return { maps, samples };
}
