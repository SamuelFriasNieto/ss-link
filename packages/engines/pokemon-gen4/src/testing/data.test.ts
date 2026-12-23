import { expect, test } from 'vitest';
import { dataFor } from '../game';
import { games } from '../identify';
import { testData } from './index';

const dataOf = (gameId: string) => testData({ engineId: 'pokemon-gen4', gameId, level: 'prefix', versionId: null, label: gameId });

test.each(games.map((g) => g.id))('%s tiene datos de prueba, con las variables donde dice su programa', (id) => {
  const data = dataOf(id);
  const { varsFlags } = dataFor(id);
  expect(data.VARS).toBe(varsFlags?.at);
  expect(data.FLAGS).toBe(varsFlags!.at + varsFlags!.vars * 2);
  for (const map of data.samples) expect(map).toBeLessThan(data.maps);
});

test('Diamante declara ausente lo que aún no se usa, con su motivo', () => {
  const { roles, program, linkRecord, scenes, storyBoss } = dataOf('diamond');
  expect(program).toBe('dp');
  expect(storyBoss).toEqual({ key: 'gym-roark' });
  expect(scenes).not.toHaveProperty('ausente');
  expect(roles.approaching).toMatchObject({ trainer: 4, size: 2 });
  expect(linkRecord).toEqual({ ausente: expect.stringMatching(/#27\d/) });
  for (const role of Object.values(roles)) expect(role).not.toHaveProperty('ausente');
});

test('Platino tiene todos los papeles de los combates, con su jefe', () => {
  const { roles, program } = dataOf('platinum');
  expect(program).not.toBe(dataOf('heart-gold').program);
  for (const role of Object.values(roles)) expect(role).not.toHaveProperty('ausente');
  expect(roles.approaching).toMatchObject({ trainer: 4, size: 2 });
  // Roco: los tres suyos y los de más, los mismos que da `difficulty.test.ts`.
  expect(roles.boss).toEqual({ trainer: 246, hard: [74, 95, 408, 142, 299], harder: [74, 95, 408, 142, 299, 246] });
});
