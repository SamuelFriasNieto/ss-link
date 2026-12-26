import { CapabilityRegistry, unavailable } from '@ss-link/core';
import { BATTLE, PARTY_CARE, POSITION, type CareBlock } from '@ss-link/family-pokemon';
import { expect, test } from 'vitest';
import { readGame } from './until';

function session(blocked: CareBlock | null, fighting = false) {
  const capabilities = new CapabilityRegistry();
  capabilities.provide(PARTY_CARE, { blocked: () => blocked, heal: () => 'busy', healing: () => false }, 'engine');
  capabilities.provide(BATTLE, { read: () => (fighting ? { kind: 'wild', foes: [], source: 'engine' } : unavailable('No hay combate')) }, 'engine');
  capabilities.provide(POSITION, { read: () => ({ world: 'johto', mapId: 78, x: 3, y: 4 }) }, 'engine');
  return { ctx: { capabilities } } as unknown as Parameters<typeof readGame>[0];
}

test('el personaje responde cuando el juego dejaría curar, haga falta o no', () => {
  for (const blocked of [null, 'healthy', 'unsupported'] as const) expect(readGame(session(blocked)).free, String(blocked)).toBe(true);
  for (const blocked of ['battle', 'not-on-field'] as const) expect(readGame(session(blocked)).free, blocked).toBe(false);
});

test('dice el combate y el sitio', () => {
  expect(readGame(session('battle', true))).toEqual({ free: false, battle: true, place: { mapId: 78, x: 3, y: 4 } });
  expect(readGame(session(null)).battle).toBe(false);
});

test('lo que el juego no sabe leer va con su motivo', () => {
  const capabilities = new CapabilityRegistry();
  for (const key of [PARTY_CARE, BATTLE, POSITION] as const) capabilities.provide(key as typeof BATTLE, unavailable('aún no'), 'engine');
  expect(readGame({ ctx: { capabilities } } as unknown as Parameters<typeof readGame>[0])).toEqual({ free: { reason: 'aún no' }, battle: { reason: 'aún no' }, place: null });
});
