import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { EngineMatch } from '@ss-link/core';
import { expect, test } from 'vitest';
import { helper, testing } from './engines';
import { UnavailableTest } from './game';

const match = (engineId: string, gameId = 'platinum') => ({ engineId, gameId, label: 'Un juego', level: 'exact' }) as EngineMatch;

test('las ayudas son las del motor que reconoce la ROM', () => {
  const { testData } = testing(match('pokemon-gen4'), 'testData', 'travel');
  expect(testData(match('pokemon-gen4')).program).toBe('pt');
});

test('lo que un motor no tiene se salta con su motivo, sin usar lo de otro', () => {
  expect(helper(match('de-otra-consola'), 'travel')).toEqual({ ausente: expect.stringContaining('de-otra-consola') });
  expect(() => testing(match('de-otra-consola'), 'travel')).toThrow(UnavailableTest);
});

test('Blanco y Negro dicen qué les falta para cada prueba', () => {
  const white = match('pokemon-gen5', 'white');
  expect(helper(white, 'testCommands')).toEqual({ ausente: expect.stringMatching(/combates.*Blanco y Negro/) });
  expect(() => testing(white, 'dataForMatch')).toThrow(/Blanco y Negro/);
  const { roles } = testing(white, 'testData').testData({ ...white, versionId: 'white-es' });
  expect(roles.approaching).toMatchObject({ trainer: 501 });
  expect(roles.single).toMatchObject({ trainer: 1 });
});

test('los mapas de muestra los tienen los dos motores', () => {
  for (const [engine, game, maps] of [
    ['pokemon-gen4', 'platinum', 593],
    ['pokemon-gen5', 'white', 427],
  ] as const) {
    const of = match(engine, game);
    const found = testing(of, 'mapSamples').mapSamples(of);
    expect(found.maps).toBe(maps);
    expect(found.samples.length).toBeGreaterThan(0);
  }
});

test('la historia se prueba con lo mismo en los dos motores', () => {
  const white = { ...match('pokemon-gen5', 'white'), versionId: 'white-es' } as EngineMatch;
  for (const of of [match('pokemon-gen4'), white]) {
    const { storyTest, savesTest } = testing(of, 'storyTest', 'savesTest');
    expect(storyTest(of).scenes).not.toHaveLength(0);
    expect(savesTest(of).copies).toHaveLength(2);
  }
});

test('ninguna herramienta elige el motor a mano', () => {
  const files = readdirSync(__dirname, { recursive: true, encoding: 'utf8' }).filter((f) => f.endsWith('.ts') && !f.includes('node_modules'));
  const direct = files.filter((f) => /from '@ss-link\/engine-/.test(readFileSync(join(__dirname, f), 'utf8')));
  expect(direct).toEqual(['engines.ts']);
});

test.each(['x', 'y'])('%s explica qué falta sin recurrir a las ayudas de DS', (id) => {
  const match6 = match('pokemon-gen6', id);
  expect(() => testing(match6, 'testCommands')).toThrow(/combate.*X e Y/);
  expect(() => testing(match6, 'travel')).toThrow(/mapa.*X e Y/);
  expect(() => testing(match6, 'savesTest')).toThrow(/partida.*X e Y/);
});
