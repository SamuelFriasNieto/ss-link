import koffi from 'koffi';
import { expect, test } from 'vitest';
import { MapDescriptor, MemoryMapInfo, readMemoryMap } from './memory-map';

/** Lo que manda un núcleo con `SET_MEMORY_MAPS`. */
function announced(list: { ptr?: unknown; offset?: number; start: number; len: number }[]) {
  const size = koffi.sizeof(MapDescriptor);
  const descriptors = koffi.alloc('uint8_t', size * Math.max(1, list.length));
  list.forEach(({ ptr = null, offset = 0, start, len }, i) =>
    koffi.encode(descriptors, i * size, MapDescriptor, { flags: 0, ptr, offset, start, select: 0, disconnect: 0, len, addrspace: null }),
  );
  const info = koffi.alloc('uint8_t', koffi.sizeof(MemoryMapInfo));
  koffi.encode(info, MemoryMapInfo, { descriptors, count: list.length });
  return info;
}

test('copia los trozos que anuncia el núcleo: su dirección, lo que miden y dónde están', () => {
  const memory = koffi.alloc('uint8_t', 64);
  koffi.encode(memory, 40, 'uint8_t', 7);
  const [first, second, ...rest] = readMemoryMap(
    announced([
      { ptr: memory, start: 0x0300_0000, len: 32 },
      { ptr: memory, offset: 32, start: 0x0200_0000, len: 16 },
    ]),
  );
  expect(rest).toEqual([]);
  expect(first).toMatchObject({ address: 0x0300_0000, length: 32, at: 0 });
  expect(second).toMatchObject({ address: 0x0200_0000, length: 16, at: 32 });
  expect(koffi.decode(second.ptr, second.at + 8, 'uint8_t')).toBe(7);
});

test('los que no llevan memoria no cuentan, y sin lista no hay ninguno', () => {
  const memory = koffi.alloc('uint8_t', 16);
  expect(
    readMemoryMap(
      announced([
        { start: 0x0e00_0000, len: 16 },
        { ptr: memory, start: 0x0200_0000, len: 0 },
      ]),
    ),
  ).toEqual([]);
  expect(readMemoryMap(announced([]))).toEqual([]);
  expect(readMemoryMap(null)).toEqual([]);
});
