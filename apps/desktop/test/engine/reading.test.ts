import { CapabilityRegistry, unavailable } from '@ss-link/core';
import { BATTLE, PARTY, PARTY_CARE, POSITION } from '@ss-link/family-pokemon';
import { expect, test } from 'vitest';
import { readGame } from '../../src/engine/reading';

function session(blocked: 'battle' | 'not-on-field' | 'healthy' | 'unsupported' | null, fighting = false) {
  const capabilities = new CapabilityRegistry();
  capabilities.provide(PARTY_CARE, { blocked: () => blocked, heal: () => 'busy', healing: () => false }, 'engine');
  capabilities.provide(BATTLE, { read: () => (fighting ? { kind: 'wild', foes: [], source: 'engine' } : unavailable('No hay combate')) }, 'engine');
  capabilities.provide(POSITION, { read: () => ({ world: 'johto', mapId: 78, x: 3, y: 4 }) }, 'engine');
  return { ctx: { capabilities } } as unknown as Parameters<typeof readGame>[0];
}

test('el personaje responde cuando el juego dejaría curar, haga falta o no', () => {
  for (const blocked of [null, 'healthy', 'unsupported'] as const) expect(readGame(session(blocked)).now.free, String(blocked)).toBe(true);
  for (const blocked of ['battle', 'not-on-field'] as const) expect(readGame(session(blocked)).now.free, blocked).toBe(false);
});

test('dice el combate y el sitio', () => {
  expect(readGame(session('battle', true)).now).toEqual({ free: false, battle: true, place: { mapId: 78, x: 3, y: 4 } });
  expect(readGame(session(null)).now.battle).toBe(false);
});

test('lo que el juego no sabe leer va con su motivo, y todo puede cruzar entre procesos', () => {
  const s = session(null);
  s.ctx.capabilities.provide(PARTY, unavailable('sin equipo'), 'engine');
  s.ctx.capabilities.provide(BATTLE, unavailable('aún no'), 'engine');
  const read = readGame(s);
  expect(read.now.battle).toEqual({ reason: 'aún no' });
  expect(structuredClone(read)).toEqual(read);
});
