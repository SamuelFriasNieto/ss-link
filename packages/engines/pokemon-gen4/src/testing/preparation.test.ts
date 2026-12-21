import { expect, test, vi } from 'vitest';
import { type CapabilityRegistry, type Emulator, type Memory } from '@ss-link/core';
import { hgss } from '../games/hgss/testing';
import { testCommands, clearRepel, allowSharingTeam } from './commands';
import * as teams from './team';

test('la Torre Quemada vuelve a mostrar al rival de una partida avanzada', () => {
  const hidden = new Set([454]);
  const scene = hgss.scenes.find(c => c.boss === 'rival-burned-tower')!;
  for (const flag of scene.clear ?? []) hidden.delete(flag);
  expect(hidden.has(454)).toBe(false);
});

test('quita el Repelente activo en las dos copias y conserva los bytes vecinos', () => {
  for (const steps of [40, 250]) {
    const bytes = new Uint8Array(0x7000);
    const offset = 0x68b4 + 0x65;
    bytes.set([21, steps, 99], offset - 1);
    clearRepel({ write: (_region, at, value) => { bytes.set(value, at); return true; } }, 0);
    expect([...bytes.slice(offset - 1, offset + 2)]).toEqual([21, 0, 99]);
  }
});

test('reemplaza el equipo incluso si coinciden especies y niveles pero no puede atacar', () => {
  const mons = teams.battleTeam(false).map(m => ({ ...m, hp: 1, moves: [{ id: 111, pp: 20 }] }));
  const capabilities = { get: () => ({ read: () => ({ mons }) }) } as unknown as CapabilityRegistry;
  const emu = {} as Emulator & Memory;
  const write = vi.spyOn(teams, 'setTeam').mockImplementation(() => { throw new Error('equipo preparado'); });
  try {
    expect(() => testCommands(emu, capabilities).obey({ op: 'prepare', evolution: false })).toThrow('equipo preparado');
    expect(write.mock.calls[0][1][0].moves[0].id).toBe(33);
  } finally {
    write.mockRestore();
  }
});

test('el equipo de reparto de nivel 40 obedece incluso al empezar la partida', () => {
  const write = vi.fn(() => true);
  allowSharingTeam({ write }, 100);
  expect(write).toHaveBeenCalledWith('main', 100 + 0x74 + 26, Uint8Array.of(255));
});
