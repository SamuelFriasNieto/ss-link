// Los nombres de juegos y versiones los pone la ventana, por su id (ADR 0075).
import type { Locale } from '@ss-link/core';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { plugins } from '../src/plugins';
import { gameName, sessionName, texts, versionName } from '../src/texts';

const engines = join(__dirname, '../../../packages/engines');
const versions = readdirSync(engines).flatMap((engine) => {
  const dir = join(engines, engine, 'versions');
  return readdirSync(dir)
    .filter((f) => f.endsWith('.json'))
    .map((f) => JSON.parse(readFileSync(join(dir, f), 'utf8')) as { id: string; label: string });
});
const games = plugins.engines.flatMap((e) => e.games);

describe.each(Object.keys(texts) as Locale[])('en %s', (locale) => {
  test('cada juego y cada versión tienen su nombre, y no sobra ninguno', () => {
    expect(Object.keys(texts[locale].games).sort()).toEqual(games.map((g) => g.id).sort());
    expect(Object.keys(texts[locale].versions).sort()).toEqual(versions.map((v) => v.id).sort());
  });
});

test('en español se llaman como en los datos de su motor', () => {
  expect(texts.es.games).toEqual(Object.fromEntries(games.map((g) => [g.id, g.name])));
  expect(texts.es.versions).toEqual(Object.fromEntries(versions.map((v) => [v.id, v.label])));
});

test('un juego o una versión que la app no conoce se llaman como digan ellos', () => {
  expect(gameName({ id: 'diamond', name: 'x' }, 'en')).toBe('Pokémon Diamond');
  expect(gameName({ id: 'otro', name: 'Otro' }, 'en')).toBe('Otro');
  expect(versionName({ versionId: 'diamond-es', label: 'x' }, 'en')).toBe('Pokémon Diamond (Spain)');
  expect(versionName({ versionId: 'toString', label: 'Otra' }, 'en')).toBe('Otra');
  expect(versionName({ versionId: null, label: 'Otra' }, 'en')).toBe('Otra');
});

test('de un amigo con una ROM sin datos, el nombre de su juego sale en tu idioma', () => {
  const rom = { sha1: '', systemId: 'nds', header: { title: '', gameCode: 'CPUF' } };
  const { versionId, label } = plugins.engines.map((e) => e.identify(rom)).find((m) => m !== null)!;
  expect((['es', 'en', 'fr'] as const).map((locale) => versionName({ versionId, label }, locale))).toEqual([
    'Pokémon Platino (CPUF)',
    'Pokémon Platinum (CPUF)',
    'Pokémon Platine (CPUF)',
  ]);
  expect(versionName({ versionId: 'platinum-fr', label: 'Pokémon Platino (Francia)' }, 'fr')).toBe('Pokémon Platino (Francia)');
});

test('tu juego dice también si la versión no está verificada, o su código si solo se conoce el juego', () => {
  const named = (level: 'exact' | 'code' | 'prefix' | null, versionId: string | null, gameId: string | null) =>
    sessionName({ level, gameId, gameCode: 'ADAE', label: 'ORIGINAL', hello: { versionId } }, 'en');
  expect(named('exact', 'diamond-es', 'diamond')).toBe('Pokémon Diamond (Spain)');
  expect(named('code', 'diamond-es', 'diamond')).toBe('Pokémon Diamond (Spain) (unverified)');
  expect(named('prefix', null, 'diamond')).toBe('Pokémon Diamond (ADAE)');
  expect(named(null, null, null)).toBe('ORIGINAL');
});
