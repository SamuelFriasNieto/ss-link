import { expect, test } from 'vitest';
import { plugins } from '../../src/plugins';
import { COLUMN, features, IN_ROOM, IN_SETTINGS } from '../../src/renderer/features';

// Una interfaz sin sitio no saldría nunca, y sin ningún error.
test('cada interfaz tiene un sitio, en la columna o en Ajustes, y solo uno', () => {
  const placed = [...COLUMN, ...IN_ROOM, ...IN_SETTINGS].filter((id) => id !== 'room' && id !== 'chat');
  expect([...placed].sort()).toEqual(Object.keys(features).sort());
});

test('cada funcionalidad de la app tiene su interfaz', () => {
  for (const f of plugins.features) expect(features[f.id], f.id).toBeDefined();
});

test('la sala y el chat están en la columna', () => {
  expect(COLUMN).toContain('room');
  expect(COLUMN).toContain('chat');
});
