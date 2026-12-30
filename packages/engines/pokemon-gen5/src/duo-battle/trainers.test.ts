import { narcFile } from '@ss-link/system-nds/testing';
import { expect, test } from 'vitest';
import { fakeRom } from '../test/fake-rom';
import { loadTeams } from './trainers';

test('los de la ROM, por su número', async () => {
  const [data, teams] = [
    narcFile([new Uint8Array(16), Uint8Array.of(0, 5, 0, 1)]),
    narcFile([new Uint8Array(0), Uint8Array.of(30, 0, 7, 0, 504 & 0xff, 504 >> 8, 0, 0)]),
  ];
  expect((await loadTeams(fakeRom({ 'a/0/9/2': data, 'a/0/9/3': teams }).reader))?.[1]).toEqual({
    trainerClass: 5,
    moves: false,
    mons: [{ species: 504, level: 7, form: 0 }],
  });
  expect(await loadTeams(fakeRom({ 'a/0/9/2': data }).reader)).toBeNull();
});
