import { MemoryView } from '@ss-link/core';
import { expect, test } from 'vitest';
import { describeBytes, parseWatch } from './watch';

test('entiende qué trozo hay que leer', () => {
  expect(parseWatch('0x08C79DA8:16')).toEqual({ address: 0x08c79da8, length: 16 });
  for (const bad of ['08C79DA8:16', '0x08C79DA8', '0x08C79DA8:0', '0xZZ:4', '']) expect(() => parseWatch(bad), bad).toThrow(/--leer/);
});

test('enseña los bytes, o dice que el juego no usa ese trozo', () => {
  const part = { address: 0x0800_0000, length: 3 };
  expect(describeBytes(part, new MemoryView({ name: 'main', base: part.address, size: 3 }, Uint8Array.of(1, 0xab, 0)))).toBe('0x08000000: 01 ab 00');
  expect(describeBytes(part, null)).toBe('0x08000000: sin usar');
});
