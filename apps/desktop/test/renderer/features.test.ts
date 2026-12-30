import { expect, test } from 'vitest';
import { plugins } from '../../src/plugins';
import { COLUMN, features, IN_ROOM, IN_SETTINGS, IN_HERE } from '../../src/renderer/features';

// Una interfaz sin sitio no saldría nunca, y sin ningún error.
test('cada interfaz de la columna tiene un solo sitio', () => {
  const placed = COLUMN.filter((id) => id !== 'here' && id !== 'room');
  expect([...placed].sort()).toEqual(Object.keys(features).sort());
});

test('cada funcionalidad de la app tiene su interfaz', () => {
  const inRoom = Object.values(IN_ROOM).map((r) => r.id as string);
  for (const f of plugins.features) expect(features[f.id] ?? IN_SETTINGS[f.id] ?? IN_HERE[f.id] ?? inRoom.includes(f.id), f.id).toBeTruthy();
  for (const id of [...Object.keys(IN_SETTINGS), ...Object.keys(IN_HERE), ...inRoom])
    expect(
      plugins.features.some((f) => f.id === id),
      id,
    ).toBe(true);
});

test('dónde estás y la sala están en la columna', () => {
  expect(COLUMN[0]).toBe('here');
  expect(COLUMN).toContain('room');
});
