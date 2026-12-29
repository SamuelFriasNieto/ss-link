import { describe, expect, test } from 'vitest';
import { ago, clock } from '../../src/renderer/ago';

const MIN = 60_000;
test.each([
  [0, 'ahora mismo'],
  [59_000, 'ahora mismo'],
  [MIN, 'hace 1 min'],
  [59 * MIN, 'hace 59 min'],
  [60 * MIN, 'hace 1 h'],
  [23.9 * 60 * MIN, 'hace 23 h'],
  [24 * 60 * MIN, 'hace 1 d'],
  [40 * 24 * 60 * MIN, 'hace 40 d'],
  [-5 * MIN, 'ahora mismo'], // el reloj del PC se ha movido
])('hace %s ms: %s', (ms, text) => {
  expect(ago(1_000_000_000_000 - ms, 1_000_000_000_000, 'es')).toBe(text);
});

describe('clock: cuándo, en corto, para los huecos de estados', () => {
  const now = new Date(2026, 11, 12, 18, 0).getTime();
  test('si fue hoy, la hora', () => {
    expect(clock(new Date(2026, 11, 12, 9, 5).getTime(), now, 'es')).toBe('09:05');
  });
  test('si fue otro día, la fecha', () => {
    expect(clock(new Date(2026, 11, 11, 23, 59).getTime(), now, 'es')).toBe('11/12');
    expect(clock(new Date(2025, 11, 12, 18, 0).getTime(), now, 'es')).toBe('12/12/2025');
  });
});
