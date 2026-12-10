import { describe, expect, test } from 'vitest';
import { MemoryView } from '@ss-link/core';
import { findPointersTo, Scanner } from './scanner';
const RAM_BASE = 0x02000000;

function ramFrom(writes: [number, number][], width: 16 | 32 = 16): MemoryView {
  const buf = new Uint8Array(256);
  const dv = new DataView(buf.buffer);
  for (const [addr, v] of writes) {
    if (width === 16) dv.setUint16(addr - RAM_BASE, v, true);
    else dv.setUint32(addr - RAM_BASE, v, true);
  }
  return new MemoryView({ name: 'main', base: RAM_BASE, size: buf.length }, buf);
}

describe('Scanner', () => {
  test('filtra por cambiado, subido, igual y sin cambiar', () => {
    const s = new Scanner(16);
    s.start(ramFrom([]));
    expect(s.count).toBe(128);

    const ram1 = ramFrom([[0x02000010, 5], [0x02000020, 9]]);
    expect(s.apply(ram1, { kind: 'changed' })).toBe(2);

    const ram2 = ramFrom([[0x02000010, 6], [0x02000020, 9]]);
    expect(s.apply(ram2, { kind: 'increased', by: 1 })).toBe(1);
    expect(s.candidates()[0]).toEqual({ addr: 0x02000010, value: 6, previous: 5 });

    expect(s.apply(ram2, { kind: 'eq', value: 6 })).toBe(1);
    expect(s.apply(ram2, { kind: 'unchanged' })).toBe(1);
  });

  test('bajada con y sin cantidad', () => {
    const s = new Scanner(16);
    s.start(ramFrom([[0x02000010, 10], [0x02000020, 10]]));
    const after = ramFrom([[0x02000010, 9], [0x02000020, 7]]);
    const s2 = new Scanner(16);
    s2.start(ramFrom([[0x02000010, 10], [0x02000020, 10]]));
    expect(s.apply(after, { kind: 'decreased' })).toBe(2);
    expect(s2.apply(after, { kind: 'decreased', by: 1 })).toBe(1);
    expect(s2.candidates()[0].addr).toBe(0x02000010);
  });

  test('ancho de 8 y 32 bits', () => {
    const s8 = new Scanner(8);
    s8.start(ramFrom([]));
    expect(s8.count).toBe(256);
    const s32 = new Scanner(32);
    s32.start(ramFrom([]));
    expect(s32.count).toBe(64);
    expect(s32.apply(ramFrom([[0x02000040, 0x12345678]], 32), { kind: 'eq', value: 0x12345678 })).toBe(1);
  });

  test('candidates respeta el límite', () => {
    const s = new Scanner(16);
    s.start(ramFrom([]));
    expect(s.candidates(3)).toHaveLength(3);
  });
});

describe('findPointersTo', () => {
  const ram = ramFrom([[0x02000004, 0x02000080]], 32);

  test('encuentra punteros cercanos y su desplazamiento', () => {
    expect(findPointersTo(ram, 0x02000090, 0x40)).toEqual([{ addr: 0x02000004, offset: 0x10 }]);
  });

  test('ignora punteros más lejos que la distancia máxima', () => {
    expect(findPointersTo(ram, 0x02000090, 0x08)).toEqual([]);
  });
});
