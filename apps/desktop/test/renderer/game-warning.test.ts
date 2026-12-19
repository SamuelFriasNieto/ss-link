import { describe, expect, test } from 'vitest';
import { gameWarnings } from '../../src/renderer/game-warning';

const friendsOnMap = { id: 'friends-on-map', name: 'Amigos en el mapa', available: true };
const team = { id: 'status-panel', name: 'Tu equipo', available: true };

describe('gameWarnings', () => {
  test('con un juego reconocido y todo disponible, no hay nada que decir', () => {
    expect(gameWarnings({ level: 'exact', features: [team, friendsOnMap] })).toEqual([]);
  });

  test('un juego que no se reconoce lo dice', () => {
    expect(gameWarnings({ level: null, features: [team] })).toEqual(['Este juego no se reconoce: algunas funciones no van a estar.']);
  });

  test.each(['code', 'prefix'] as const)('una versión sin comprobar (%s) lo dice', (level) => {
    expect(gameWarnings({ level, features: [team] })).toEqual(['Esta versión del juego no está comprobada: puede que algo no funcione bien.']);
  });

  test('cada funcionalidad que no está, con su motivo, después de lo del juego', () => {
    const off = { ...friendsOnMap, available: false, reason: 'Este juego no tiene personajes en el mapa' };
    expect(gameWarnings({ level: 'prefix', features: [team, off] })).toEqual([
      'Esta versión del juego no está comprobada: puede que algo no funcione bien.',
      'Amigos en el mapa: Este juego no tiene personajes en el mapa.',
    ]);
  });

  test('una funcionalidad que está pero ahora dice que no puede, con su motivo (ADR 0048)', () => {
    expect(gameWarnings({ level: 'exact', features: [team, friendsOnMap], now: { 'friends-on-map': 'Esta versión del juego no se reconoce' } })).toEqual([
      'Amigos en el mapa: Esta versión del juego no se reconoce.',
    ]);
    expect(gameWarnings({ level: 'exact', features: [team, friendsOnMap], now: { 'friends-on-map': null } })).toEqual([]);
  });

  test('sin motivo, dice que no está', () => {
    expect(gameWarnings({ level: 'exact', features: [{ ...friendsOnMap, available: false }] })).toEqual(['Amigos en el mapa: no está disponible.']);
  });

  test('un motivo que ya acaba en punto no lleva otro', () => {
    const off = { ...friendsOnMap, available: false, reason: 'No va.' };
    expect(gameWarnings({ level: 'exact', features: [off] })).toEqual(['Amigos en el mapa: No va.']);
  });
});
