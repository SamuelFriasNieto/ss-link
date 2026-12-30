import { MemoryView } from '@ss-link/core';
import { expect, test } from 'vitest';
import { describeBytes, locate, parseWatch } from './watch';

test('entiende qué trozo hay que leer', () => {
  expect(parseWatch('0x08C79DA8:16')).toEqual({ address: 0x08c79da8, length: 16 });
  for (const bad of ['08C79DA8:16', '0x08C79DA8', '0x08C79DA8:0', '0xZZ:4', '']) expect(() => parseWatch(bad), bad).toThrow(/--leer/);
});

test('sigue un puntero: lo que se quiere leer cambia de sitio durante el juego', () => {
  const watch = parseWatch('[0x03005D8C]+0x4:2');
  expect(watch).toEqual({ address: 0x03005d8c, plus: 4, length: 2 });
  expect(parseWatch('[0x03005d8c]:2')).toEqual({ address: 0x03005d8c, plus: 0, length: 2 });
  for (const bad of ['[0x03005D8C]+4:0', '[0x03005D8C+4:2', '[0x03005D8C]4:2', '0x03005D8C+4:2']) expect(() => parseWatch(bad), bad).toThrow(/--leer/);

  const memory = (pointer: number | null) => ({
    read: ({ address }: { address: number }) =>
      pointer !== null && address === 0x03005d8c
        ? new MemoryView({ name: 'main', base: address, size: 4 }, new Uint8Array(Uint32Array.of(pointer).buffer))
        : null,
  });
  expect(locate(watch, memory(0x03001a48).read)).toEqual({ address: 0x03001a4c, length: 2 });
  expect(locate(watch, memory(0).read)).toBeNull(); // el juego aún no lo ha puesto
  expect(locate(watch, memory(null).read)).toBeNull();
  expect(locate(parseWatch('0x03005D8C:4'), memory(null).read)).toEqual({ address: 0x03005d8c, length: 4 });
});

test('enseña los bytes, o dice que el juego no usa ese trozo', () => {
  const part = { address: 0x0800_0000, length: 3 };
  expect(describeBytes(part, new MemoryView({ name: 'main', base: part.address, size: 3 }, Uint8Array.of(1, 0xab, 0)))).toBe('0x08000000: 01 ab 00');
  expect(describeBytes(part, null)).toBe('0x08000000: sin usar');
  const pointed = { address: 0x03005d8c, plus: 4, length: 1 };
  expect(describeBytes(pointed, new MemoryView({ name: 'main', base: 0x03001a4c, size: 1 }, Uint8Array.of(9)))).toBe('[0x03005D8C]+4 (0x03001A4C): 09');
  expect(describeBytes(pointed, null)).toBe('[0x03005D8C]+4: sin usar');
});
