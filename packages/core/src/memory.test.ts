import { describe, expect, test } from 'vitest';
import { MemoryView, resolveChain, type MemoryRegion } from './memory';

const MAIN: MemoryRegion = { name: 'main', base: 0x02000000, size: 0x100 };

function view(): MemoryView {
  const buf = new Uint8Array(0x100);
  const dv = new DataView(buf.buffer);
  dv.setUint32(0x10, 0x02000040, true); // puntero válido
  dv.setUint16(0x44, 0x1234, true);
  dv.setUint32(0x20, 0, true); // puntero nulo
  dv.setUint32(0x30, 0x08000000, true); // puntero fuera de la región
  return new MemoryView(MAIN, buf);
}

describe('MemoryView', () => {
  test('lee little-endian con las direcciones de la región', () => {
    const v = view();
    expect(v.u16(0x02000044)).toBe(0x1234);
    expect(v.u32(0x02000010)).toBe(0x02000040);
    expect(v.u8(0x02000044)).toBe(0x34);
    expect(v.region).toBe(MAIN);
  });

  test('fuera de rango devuelve null', () => {
    const v = view();
    expect(v.u32(0x01ffffff)).toBeNull();
    expect(v.u32(0x020000fe)).toBeNull();
    expect(v.bytes(0x020000f0, 0x20)).toBeNull();
  });

  test('otra región con otra base', () => {
    const iwram = new MemoryView({ name: 'iwram', base: 0x03000000, size: 4 }, Uint8Array.of(1, 2, 3, 4));
    expect(iwram.u8(0x03000002)).toBe(3);
    expect(iwram.u8(0x02000000)).toBeNull();
  });
});

describe('resolveChain', () => {
  test('cadena vacía = dirección fija', () => {
    expect(resolveChain(view(), 0x02000044, [])).toBe(0x02000044);
  });

  test('sigue punteros', () => {
    expect(resolveChain(view(), 0x02000010, [4])).toBe(0x02000044);
  });

  test('puntero nulo o fuera de la región devuelve null', () => {
    expect(resolveChain(view(), 0x02000020, [4])).toBeNull();
    expect(resolveChain(view(), 0x02000030, [0])).toBeNull();
  });
});
