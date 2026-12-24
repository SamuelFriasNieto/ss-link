import { expect, test } from 'vitest';
import { plugins } from '../../src/plugins';
import { COLUMN, features, IN_ROOM, IN_SETTINGS, IN_HERE } from '../../src/renderer/features';

// Una interfaz sin sitio no saldría nunca, y sin ningún error.
test('cada interfaz de la columna tiene un solo sitio', () => {
  const placed = [...COLUMN, ...IN_ROOM].filter((id) => id !== 'here' && id !== 'room' && id !== 'chat');
  expect([...placed].sort()).toEqual(Object.keys(features).sort());
});

test('cada funcionalidad de la app tiene su interfaz', () => {
  for (const f of plugins.features) expect(features[f.id] ?? IN_SETTINGS[f.id] ?? IN_HERE[f.id], f.id).toBeDefined();
  for (const id of [...Object.keys(IN_SETTINGS), ...Object.keys(IN_HERE)]) expect(plugins.features.some(f => f.id === id), id).toBe(true);
});

test('dónde estás, la sala y el chat están en la columna', () => {
  expect(COLUMN[0]).toBe('here');
  expect(COLUMN).toContain('room');
  expect(COLUMN).toContain('chat');
});
