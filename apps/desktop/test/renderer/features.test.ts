import { expect, test } from 'vitest';
import { plugins } from '../../src/plugins';
import { COLUMN, features, IN_ROOM, IN_SETTINGS, IN_TOOLBAR } from '../../src/renderer/features';

// Una interfaz sin sitio no saldría nunca, y sin ningún error.
test('cada interfaz de la columna tiene un solo sitio', () => {
  const placed = [...COLUMN, ...IN_ROOM].filter((id) => id !== 'room' && id !== 'chat');
  expect([...placed].sort()).toEqual(Object.keys(features).sort());
});

test('cada funcionalidad de la app tiene su interfaz', () => {
  for (const f of plugins.features) expect(features[f.id] ?? IN_SETTINGS[f.id] ?? IN_TOOLBAR[f.id], f.id).toBeDefined();
  for (const id of [...Object.keys(IN_SETTINGS), ...Object.keys(IN_TOOLBAR)]) expect(plugins.features.some(f => f.id === id), id).toBe(true);
});

test('la sala y el chat están en la columna', () => {
  expect(COLUMN).toContain('room');
  expect(COLUMN).toContain('chat');
});
