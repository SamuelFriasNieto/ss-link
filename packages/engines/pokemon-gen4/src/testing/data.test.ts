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

test('lo que aún no se prueba en Platino dice por qué, para que las herramientas lo salten', () => {
  const { roles: { approaching, ...roles }, scenes, storyBoss, dialogue, outside, program } = dataOf('platinum');
  expect(program).not.toBe(dataOf('heart-gold').program);
  for (const role of [...Object.values(roles), scenes, storyBoss, dialogue, outside]) expect(role).toEqual({ ausente: expect.stringMatching(/\S/) });
  // Al que te ve se llega con una copia de la partida (`arriveAt`): para leer un combate basta.
  expect(approaching).toMatchObject({ trainer: 4, size: 2 });
});
