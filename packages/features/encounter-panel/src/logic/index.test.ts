import { CapabilityRegistry, EventBus, PortRegistry, UI_BRIDGE, unavailable, type CoreEvents, type SessionContext, type UiBridge } from '@ss-link/core';
import { BATTLE } from '@ss-link/family-pokemon';
import { partyMon } from '@ss-link/family-pokemon/testing';
import { describe, expect, test } from 'vitest';
import type { EncounterMsg } from '../messages';
import { encounterPanelLogic } from './index';

const hoothoot = partyMon({ pid: 2, species: 163, nickname: 'HOOTHOOT', level: 2, hp: 14, maxHp: 14, ability: 51 });

function ctx() {
  const posted: EncounterMsg[] = [];
  const bridge: UiBridge = { channel: <M>() => ({ post: (m: M) => void posted.push(m as EncounterMsg), on: () => ({ dispose() {} }) }) };
  const ports = new PortRegistry();
  ports.set(UI_BRIDGE, bridge);
  const events = new EventBus<CoreEvents>();
  const c: SessionContext = { rom: { sha1: 'x', header: { title: 'T', gameCode: 'IPKE' }, systemId: 'nds' }, match: null, capabilities: new CapabilityRegistry(), ports, events, memory: () => null };
  let count = 0;
  const frames = (n: number) => {
    for (let i = 0; i < n; i++) events.emit('frame', ++count);
  };
  return { c, posted, frames };
}

describe('encounterPanelLogic', () => {
  test('cada 6 fotogramas envía el rival salvaje', () => {
    const { c, posted, frames } = ctx();
    c.capabilities.provide(BATTLE, { read: () => ({ opponents: [hoothoot], source: 'engine' }) }, 'engine');
    encounterPanelLogic.activate(c);
    frames(5);
    expect(posted).toEqual([]);
    frames(1);
    expect(posted).toEqual([{ opponents: [hoothoot] }]);
  });

  test('sin combate, envía el motivo', () => {
    const { c, posted, frames } = ctx();
    c.capabilities.provide(BATTLE, { read: () => unavailable('No hay combate') }, 'engine');
    encounterPanelLogic.activate(c);
    frames(6);
    expect(posted).toEqual([{ reason: 'No hay combate' }]);
  });

  test('si el juego no ofrece BATTLE, envía el motivo sin romperse', () => {
    const { c, posted, frames } = ctx();
    encounterPanelLogic.activate(c);
    frames(6);
    expect(posted).toHaveLength(1);
    expect('reason' in posted[0]).toBe(true);
  });
});
