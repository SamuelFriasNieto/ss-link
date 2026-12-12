import { CapabilityRegistry, EventBus, PortRegistry, UI_BRIDGE, unavailable, type CoreEvents, type SessionContext, type UiBridge } from '@ss-link/core';
import { PARTY, POSITION, type PartyMon } from '@ss-link/family-pokemon';
import { partyMon } from '@ss-link/family-pokemon/testing';
import { describe, expect, test } from 'vitest';
import type { StatusMsg } from '../messages';
import { statusPanelLogic } from './index';

const chikorita: PartyMon = partyMon({ pid: 1, species: 152, nickname: 'CHIKORITA', level: 5, hp: 20, maxHp: 20 });

function ctx() {
  const posted: StatusMsg[] = [];
  const bridge: UiBridge = { channel: <M>() => ({ post: (m: M) => void posted.push(m as StatusMsg), on: () => ({ dispose() {} }) }) };
  const ports = new PortRegistry();
  ports.set(UI_BRIDGE, bridge);
  const events = new EventBus<CoreEvents>();
  const c: SessionContext = {
    rom: { sha1: 'x', header: { title: 'T', gameCode: 'IPGS' }, systemId: 'nds' },
    match: null,
    capabilities: new CapabilityRegistry(),
    ports,
    events,
    memory: () => null,
  };
  let count = 0; // los fotogramas siguen contando entre llamadas
  const frames = (n: number) => {
    for (let i = 0; i < n; i++) events.emit('frame', ++count);
  };
  return { c, posted, frames };
}

describe('statusPanelLogic', () => {
  test('declara que necesita el canal con la interfaz', () => {
    expect(statusPanelLogic.requiresPorts).toEqual([UI_BRIDGE]);
  });

  test('cada 6 fotogramas envía posición y equipo', () => {
    const { c, posted, frames } = ctx();
    c.capabilities.provide(POSITION, { read: () => ({ world: 'johto', mapId: 60, x: 695, y: 399 }) }, 'engine');
    c.capabilities.provide(PARTY, { read: () => ({ mons: [chikorita], source: 'engine' }) }, 'engine');
    statusPanelLogic.activate(c);
    frames(5);
    expect(posted).toEqual([]);
    frames(1);
    expect(posted).toEqual([{ position: { world: 'johto', mapId: 60, x: 695, y: 399 }, party: { mons: [chikorita], source: 'engine' } }]);
  });

  test('si algo no está disponible, envía el motivo', () => {
    const { c, posted, frames } = ctx();
    c.capabilities.provide(POSITION, unavailable('No hay datos para esta versión (IPGE)'), 'engine');
    c.capabilities.provide(PARTY, { read: () => unavailable('Todavía no hay equipo') }, 'engine');
    statusPanelLogic.activate(c);
    frames(6);
    expect(posted[0]).toEqual({ position: { reason: 'No hay datos para esta versión (IPGE)' }, party: { reason: 'Todavía no hay equipo' } });
  });

  test('al desactivarse deja de enviar', () => {
    const { c, posted, frames } = ctx();
    statusPanelLogic.activate(c).dispose();
    frames(12);
    expect(posted).toEqual([]);
  });
});
