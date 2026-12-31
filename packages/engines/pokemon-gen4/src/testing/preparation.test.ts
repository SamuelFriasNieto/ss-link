import { expect, test, vi } from 'vitest';
import { type CapabilityRegistry, type Emulator, type Memory, MemoryView, unavailable } from '@ss-link/core';
import { DUO_BATTLE, PLAYER_BATTLE } from '@ss-link/family-pokemon';
import { type CommandProgram } from './commands';
import { dataFor, game } from '../game';
import { hgss } from '../games/hgss/testing';
import { monField, testCommands, setRepel, allowTestTeam } from './commands';
import * as teams from './team';

const platinum = { ...dataFor('platinum'), linkRecord: 20 } as CommandProgram;
const hgssProgram: CommandProgram = { ...game, linkRecord: 21 };

/** Una memoria que es solo esos bytes. */
const flat = (bytes: Uint8Array): Pick<Memory, 'read' | 'write'> => ({
  read: (_region, part) => new MemoryView({ name: 'main', base: part!.address, size: part!.length }, bytes.slice(part!.address, part!.address + part!.length)),
  write: (_region, at, value) => {
    bytes.set(value, at);
    return true;
  },
});

test('la Torre Quemada vuelve a mostrar al rival de una partida avanzada', () => {
  const hidden = new Set([454]);
  const scene = hgss.scenes.find((c) => c.boss === 'rival-burned-tower')!;
  for (const flag of scene.clear ?? []) hidden.delete(flag);
  expect(hidden.has(454)).toBe(false);
});

test('en HG/SS, quita el Repelente activo en las dos copias y conserva los bytes vecinos', () => {
  for (const steps of [40, 250]) {
    const bytes = new Uint8Array(0x7000);
    const offset = 0x68b4 + 0x65;
    bytes.set([21, steps, 99], offset - 1);
    setRepel(flat(bytes), 0, hgssProgram, 0);
    expect([...bytes.slice(offset - 1, offset + 2)]).toEqual([21, 0, 99]);
  }
});

test('en Platino, el Repelente se busca por el índice de las partes de la partida (#226)', () => {
  const bytes = new Uint8Array(0x30000);
  const { pages } = platinum.wildSpecial!;
  new DataView(bytes.buffer).setUint32(pages.at + 25 * pages.size, 25, true);
  new DataView(bytes.buffer).setUint32(pages.at + 25 * pages.size + pages.location, 0x7f24, true);
  setRepel(flat(bytes), 0, platinum, 100);
  expect([...bytes.slice(pages.data + 0x7f24 + 0x14e, pages.data + 0x7f24 + 0x151)]).toEqual([0, 100, 0]);
});

test('reemplaza el equipo incluso si coinciden especies y niveles pero no puede atacar', () => {
  const mons = teams.battleTeam(false).map((m) => ({ ...m, hp: 1, moves: [{ id: 111, pp: 20 }] }));
  const capabilities = { get: () => ({ read: () => ({ mons }) }) } as unknown as CapabilityRegistry;
  const emu = {} as Emulator & Memory;
  const write = vi.spyOn(teams, 'setTeam').mockImplementation(() => {
    throw new Error('equipo preparado');
  });
  try {
    expect(() => testCommands(emu, capabilities, hgssProgram).obey({ op: 'prepare', evolution: false })).toThrow('equipo preparado');
    expect(write.mock.calls[0][1][0].moves[0].id).toBe(33);
  } finally {
    write.mockRestore();
  }
});

test('el equipo de reparto de nivel 40 obedece incluso al empezar la partida', () => {
  const write = vi.fn(() => true);
  allowTestTeam({ write }, 100, game);
  expect(write).toHaveBeenCalledWith('main', 100 + 0x74 + 26, Uint8Array.of(255));
  allowTestTeam({ write }, 100, platinum);
  expect(write).toHaveBeenCalledWith('main', 100 + 0x7c + 26, Uint8Array.of(255));
});

test.each([
  ['HG/SS', hgssProgram, 0x02111880, 0xa0, 0xdf4 + 368 * 2],
  ['Platino, sin combates en pareja', platinum, 0x021c0994, 0xac, 0xdc0 + 288 * 2],
] as const)('las órdenes encuentran la partida y sus marcas donde las pone su programa: %s', (_name, program, pointer, partyAt, flagsAt) => {
  const [block, trainer] = [0x02270000, 4];
  const ram = new Uint8Array(0x400000);
  const dv = new DataView(ram.buffer);
  dv.setUint32(pointer - 0x02000000, block, true);
  [6, 1, 0x12345678].forEach((n, i) => dv.setUint32(block - 0x02000000 + partyAt + i * 4, n, true));
  const beaten = block - 0x02000000 + flagsAt + ((1360 + trainer) >> 3);
  ram[beaten] = 0xff;
  const emu = {
    read: () => new MemoryView({ name: 'main', base: 0x02000000, size: ram.length }, ram),
    write: (_region: string, at: number, bytes: Uint8Array) => (ram.set(bytes, at - 0x02000000), true),
  } as unknown as Emulator & Memory;
  const capabilities = {
    get: (key: unknown) =>
      program === platinum && (key === DUO_BATTLE || key === PLAYER_BATTLE) ? unavailable('aún no') : { read: () => ({ mons: [{ pid: 0x12345678 }] }) },
  } as unknown as CapabilityRegistry;
  const { obey } = testCommands(emu, capabilities, program);
  expect(obey({ op: 'beaten', trainers: [trainer] })).toEqual([1]);
  obey({ op: 'unbeat', trainers: [trainer] });
  expect(obey({ op: 'beaten', trainers: [trainer] })).toEqual([0]);
  expect(ram[beaten]).toBe(0xff & ~(1 << ((1360 + trainer) & 7)));
});

test.each([
  [false, 250],
  [true, 0],
])('al preparar la partida, el Repelente no depende de lo que le quede: con salvajes (%s), %i pasos', (wild, steps) => {
  const [block, left] = [0x02270000, 0x68b4 + 0x65];
  const ram = new Uint8Array(0x400000);
  const dv = new DataView(ram.buffer);
  dv.setUint32(0x111880, block, true);
  [6, 1, 0x12345678].forEach((n, i) => dv.setUint32(block - 0x02000000 + 0xa0 + i * 4, n, true));
  ram[block - 0x02000000 + left] = 3; // se acabaría andando hacia el entrenador
  const emu = {
    read: () => new MemoryView({ name: 'main', base: 0x02000000, size: ram.length }, ram),
    write: (_region: string, at: number, bytes: Uint8Array) => (ram.set(bytes, at - 0x02000000), true),
  } as unknown as Emulator & Memory;
  const capabilities = { get: () => ({ read: () => ({ mons: [{ pid: 0x12345678 }] }) }) } as unknown as CapabilityRegistry;
  vi.spyOn(teams, 'setTeam').mockImplementation(() => {});
  try {
    expect(() => testCommands(emu, capabilities, hgssProgram).obey({ op: 'prepare', evolution: false, wild })).toThrow(); // lo que sigue llama a funciones del juego
  } finally {
    vi.restoreAllMocks();
  }
  expect(ram[block - 0x02000000 + left]).toBe(steps);
});

test('los datos de un Pokémon van con el número de cada programa', () => {
  const diamond = { monData: { hp: 162 } };
  expect([6, 58, 76, 163, 165].map((what) => monField(diamond, what))).toEqual([6, 58, 76, 162, 164]);
  expect([6, 163].map((what) => monField(hgssProgram, what))).toEqual([6, 163]);
});
