import type { Locale } from '@ss-link/core';
import { describe, expect, test } from 'vitest';
import { plugins } from '../src/plugins';
import { COLUMN } from '../src/renderer/features';
import { PARTS } from '../src/renderer/layout';
import { featureName, texts } from '../src/texts';

describe.each(Object.keys(texts) as Locale[])('los textos de la ventana en %s', (locale) => {
  // El `name` de un plugin es para los registros (ADR 0075): cómo se llama para el jugador lo dice la ventana.
  test('cada funcionalidad tiene su nombre, y no sobra ninguno', () => {
    expect(Object.keys(texts[locale].features).sort()).toEqual(plugins.features.map((f) => f.id).sort());
  });

  test('todo lo que se puede quitar de la columna tiene su nombre', () => {
    expect(Object.keys(texts[locale].panels).sort()).toEqual([...COLUMN, ...Object.values(PARTS).flat()].sort());
  });
});

test('una funcionalidad se llama como dice la ventana, y una sin nombre, como su plugin', () => {
  expect(featureName({ id: 'friends-on-map', name: 'x' }, 'es')).toBe('Amigos en el mapa');
  expect(featureName({ id: 'friends-on-map', name: 'x' }, 'en')).toBe('Friends on the map');
  expect(featureName({ id: 'friends-on-map', name: 'x' }, 'fr')).toBe('Amis sur la carte');
  expect(featureName({ id: 'toString', name: 'Otra' }, 'en')).toBe('Otra');
});
