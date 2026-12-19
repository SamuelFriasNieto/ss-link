import { expect, test } from 'vitest';
import type { WirePosition } from '@ss-link/family-pokemon';
import { isNear } from './near';

const at = (mapId: number, x: number, y: number): WirePosition => ({ protocol: 1, world: 'johto', mapId, x, y });

test('cerca es el mismo mapa y 8 casillas o menos en cada eje', () => {
  expect(isNear(at(35, 10, 10), at(35, 18, 2))).toBe(true);
  expect(isNear(at(35, 10, 10), at(35, 19, 10))).toBe(false);
  expect(isNear(at(35, 10, 10), at(36, 10, 10))).toBe(false);
  expect(isNear(at(35, 10, 10), { ...at(35, 10, 10), world: 'kanto' })).toBe(false);
});

test('sin saber dónde está uno de los dos, no', () => {
  expect(isNear(null, at(35, 10, 10))).toBe(false);
  expect(isNear(at(35, 10, 10), undefined)).toBe(false);
});
