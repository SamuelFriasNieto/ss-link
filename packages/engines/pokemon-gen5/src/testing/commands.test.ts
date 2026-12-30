import { decodePartyPk5, encodePartyPk5 } from '@ss-link/family-pokemon';
import { partyMon } from '@ss-link/family-pokemon/testing';
import { expect, test } from 'vitest';
import { CapabilityRegistry, type Emulator, type EngineMatch } from '@ss-link/core';
import { program } from '../game';
import { FakeMap } from '../test/fake-map';
import { loadVersions } from '../versions';
import { expAt, gameCommands, grown, hidden, levelFor, setField } from './commands';

const raw = encodePartyPk5(partyMon({ generation: 5, pid: 0x12345678, species: 160, nickname: 'X', level: 5, hp: 20, maxHp: 20, nature: 0 }));
const expOf = (mon: Uint8Array) => hidden(mon).exp;

test('la curva es la de los iniciales', () => {
  expect([2, 3, 10, 40, 100].map(expAt)).toEqual([9, 57, 560, 56660, 1059860]);
  expect([0, 8, 9, 56, 57, 559, 560].map(levelFor)).toEqual([1, 1, 2, 2, 3, 9, 10]);
});

test('cambia la experiencia con su nivel, y lo que se le pida, y sigue siendo un Pokémon que se lee', () => {
  const at9 = grown(raw, 559);
  expect(expOf(at9)).toBe(559);
  expect(decodePartyPk5(at9)).toMatchObject({ species: 160, level: 9, nickname: 'X' });
  const changed = [
    [6, 216],
    [54, 332],
    [58, 20],
    [76, 1],
    [163, 0],
    [164, 999],
    [165, 100],
    [167, 90],
  ].reduce((mon, [what, value]) => setField(mon, what, value), at9);
  expect(decodePartyPk5(changed)).toMatchObject({ item: 216, moves: [{ id: 332, pp: 20 }], egg: true, hp: 0, maxHp: 999, stats: { atk: 100, spe: 90 } });
  expect(expOf(changed)).toBe(559);
  expect(decodePartyPk5(setField(changed, 76, 0))!.egg).toBe(false);
  expect(() => setField(raw, 999, 1)).toThrow(/999/);
});

test.each([
  [false, 250],
  [true, 0],
])('al preparar la partida, el Repelente no depende de lo que le quede: con salvajes (%s), %i pasos', (wild, steps) => {
  const [control, save] = [0x0221b598, 0x0221bb6c];
  const game = new FakeMap();
  const [version] = loadVersions();
  game.w(version.savePointer, control);
  game.w(control + program.save.block, save);
  const left = save + program.save.repel - 0x02000000;
  game.raw[left] = 3; // se acabaría andando hacia el entrenador
  const match = { versionId: version.id, label: version.id } as EngineMatch;
  gameCommands(game.memory as Emulator & typeof game.memory, new CapabilityRegistry(), match).obey({ op: 'prepare', evolution: false, wild });
  expect(game.raw[left]).toBe(steps);
});
