import { CapabilityRegistry, EventBus, PortRegistry, UI_BRIDGE, unavailable, type CoreEvents, type SessionContext, type UiBridge } from '@ss-link/core';
import { BATTLE, GAME_TEXT, type NamesMsg } from '@ss-link/family-pokemon';
import { partyMon } from '@ss-link/family-pokemon/testing';
import { describe, expect, test } from 'vitest';
import type { EncounterPanelMessage } from '../messages';
import { encounterPanelLogic } from './index';

const hoothoot = partyMon({ pid: 2, species: 163, nickname: 'HOOTHOOT', level: 2, hp: 14, maxHp: 14, ability: 51 });

function ctx() {
  const posted: EncounterPanelMessage[] = [];
  const listeners = new Set<(m: unknown) => void>();
  const bridge: UiBridge = {
    channel: <M>() => ({
      post: (m: M) => void posted.push(m as EncounterPanelMessage),
      on: (cb: (m: M) => void) => (listeners.add(cb as (m: unknown) => void), { dispose: () => void listeners.delete(cb as (m: unknown) => void) }),
    }),
  };
  const ports = new PortRegistry();
  ports.set(UI_BRIDGE, bridge);
  const events = new EventBus<CoreEvents>();
  const c: SessionContext = { rom: { sha1: 'x', header: { title: 'T', gameCode: 'IPKE' }, systemId: 'nds' }, match: null, capabilities: new CapabilityRegistry(), ports, events, memory: () => null };
  let count = 0;
  const frames = (n: number) => {
    for (let i = 0; i < n; i++) events.emit('frame', ++count);
  };
  const ui = async (m: unknown) => {
    listeners.forEach((cb) => cb(m));
    await new Promise((r) => setTimeout(r, 0));
  };
  return { c, posted, frames, ui };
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

  // Los nombres del juego (ADR 0042): salen de la ROM propia, los pida la interfaz o no.
  const namesMsg: NamesMsg = { t: 'names', moves: ['move0', 'move1'], abilities: ['ability0', 'ability1'], items: ['item0', 'item1'] };

  test('al activarse manda los nombres sin que se los pidan', async () => {
    const { c, posted } = ctx();
    c.capabilities.provide(GAME_TEXT, { names: async (kind) => [kind + '0', kind + '1'] }, 'engine');
    encounterPanelLogic.activate(c);
    await new Promise((r) => setTimeout(r, 0));
    expect(posted).toEqual([namesMsg]);
  });

  test('contesta con los nombres que pide la interfaz', async () => {
    const { c, posted, ui } = ctx();
    c.capabilities.provide(GAME_TEXT, { names: async (kind) => [kind + '0', kind + '1'] }, 'engine');
    encounterPanelLogic.activate(c);
    await ui({ t: 'names' });
    expect(posted).toEqual([namesMsg, namesMsg]);
  });

  test('sin GAME_TEXT, contesta las tres listas a null', async () => {
    const { c, posted, ui } = ctx();
    encounterPanelLogic.activate(c);
    await ui({ t: 'names' });
    expect(posted.at(-1)).toEqual({ t: 'names', moves: null, abilities: null, items: null });
  });

  test('al desactivarse deja de contestar', async () => {
    const { c, posted, ui } = ctx();
    encounterPanelLogic.activate(c).dispose();
    await ui({ t: 'names' });
    expect(posted.filter((m) => 't' in m)).toHaveLength(1); // solo el de la activación, que ya salió
  });
});
