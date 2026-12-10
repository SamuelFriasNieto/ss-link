import { expect, test } from 'vitest';
import { AudioRing } from '../../src/renderer/audio-ring';

test('si se llena descarta lo más antiguo', () => {
  const r = new AudioRing(4);
  r.push(Int16Array.of(1, 2, 3, 4, 5, 6, 7, 8, 9, 10));
  expect(r.size).toBe(4);
});

test('si se vacía rellena con silencio', () => {
  const r = new AudioRing(4);
  r.push(Int16Array.of(1, 2, 3, 4, 5, 6, 7, 8, 9, 10));
  const L = new Float32Array(6);
  const R = new Float32Array(6);
  r.pull(L, R);
  expect(L[0]).toBeCloseTo(3 / 32768);
  expect(R[0]).toBeCloseTo(4 / 32768);
  expect(L[3]).toBeCloseTo(9 / 32768);
  expect(Array.from(L.slice(4))).toEqual([0, 0]);
  expect(Array.from(R.slice(4))).toEqual([0, 0]);
  expect(r.size).toBe(0);
});
