import koffi from 'koffi';
import { expect, test } from 'vitest';
import { copyNative, readNative, writeNative } from './libretro';

// Las ROM de HeartGold/SoulSilver ocupan 128 MiB; koffi no admite arrays de más de 64 Mi elementos.
test('copia a memoria nativa más de 64 MiB (una ROM de 128 MiB)', () => {
  const size = 128 << 20;
  const bytes = new Uint8Array(size);
  bytes[0] = 1;
  bytes[(64 << 20) + 5] = 2;
  bytes[size - 1] = 3;
  const mem = koffi.alloc('uint8_t', size);
  try {
    writeNative(mem, bytes);
    const back = readNative(mem, size);
    expect([back[0], back[(64 << 20) + 5], back[size - 1]]).toEqual([1, 2, 3]);
  } finally {
    koffi.free(mem);
  }
}, 30000);

test('escribe desde un desplazamiento sin tocar lo demás', () => {
  const mem = koffi.alloc('uint8_t', 8);
  try {
    writeNative(mem, new Uint8Array(8).fill(9));
    writeNative(mem, Uint8Array.of(1, 2), 4);
    expect([...readNative(mem, 8)]).toEqual([9, 9, 9, 9, 1, 2, 9, 9]);
  } finally {
    koffi.free(mem);
  }
});

test.skipIf(process.platform !== 'win32')('copia a un búfer que ya existe, solo lo que cabe en él', () => {
  const mem = koffi.alloc('uint8_t', 8);
  try {
    writeNative(mem, Uint8Array.of(1, 2, 3, 4, 5, 6, 7, 8));
    const all = new Uint8Array(6).fill(9);
    copyNative(mem, all.subarray(1, 5));
    expect([...all]).toEqual([9, 1, 2, 3, 4, 9]);
  } finally {
    koffi.free(mem);
  }
});
