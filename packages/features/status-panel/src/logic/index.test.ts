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

  test('cada 6 fotogramas envía el equipo', () => {
    const { c, posted, frames } = ctx();
    c.capabilities.provide(PARTY, { read: () => ({ mons: [chikorita], source: 'engine' }) }, 'engine');
    statusPanelLogic.activate(c);
    frames(5);
    expect(posted).toEqual([]);
    frames(1);
    expect(posted).toEqual([{ party: { mons: [chikorita], source: 'engine' } }]);
  });

  // El panel ya no enseña el mapa ni las coordenadas: leerlas copiaría memoria para nada.
  test('no lee la posición', () => {
    const { c, frames } = ctx();
    let reads = 0;
    c.capabilities.provide(POSITION, { read: () => (reads++, { world: 'johto', mapId: 60, x: 695, y: 399 }) }, 'engine');
    c.capabilities.provide(PARTY, { read: () => ({ mons: [chikorita], source: 'engine' }) }, 'engine');
    statusPanelLogic.activate(c);
    frames(12);
    expect(reads).toBe(0);
  });

  test('si no hay equipo, envía el motivo', () => {
    const { c, posted, frames } = ctx();
    c.capabilities.provide(PARTY, { read: () => unavailable('Todavía no hay equipo') }, 'engine');
    statusPanelLogic.activate(c);
    frames(6);
    expect(posted[0]).toEqual({ party: { reason: 'Todavía no hay equipo' } });
  });

  test('sin la capacidad del equipo, envía su motivo', () => {
    const { c, posted, frames } = ctx();
    c.capabilities.provide(PARTY, unavailable('Este juego no se reconoce'), 'engine');
    statusPanelLogic.activate(c);
    frames(6);
    expect(posted[0]).toEqual({ party: { reason: 'Este juego no se reconoce' } });
  });

  test('al desactivarse deja de enviar', () => {
    const { c, posted, frames } = ctx();
    statusPanelLogic.activate(c).dispose();
    frames(12);
    expect(posted).toEqual([]);
  });
});
