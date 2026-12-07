import { describe, expect, test } from 'vitest';
import { Ram, resolveChain } from '../../src/game/ram';

function fakeRam(): Ram {
  const buf = new Uint8Array(0x100);
  const dv = new DataView(buf.buffer);
  dv.setUint32(0x10, 0x02000040, true); // puntero válido
  dv.setUint16(0x44, 0x1234, true);
  dv.setUint32(0x20, 0, true); // puntero nulo
  dv.setUint32(0x30, 0x08000000, true); // puntero fuera de la RAM
  return new Ram(buf);
}

describe('Ram', () => {
  test('lee little-endian', () => {
    const ram = fakeRam();
    expect(ram.u16(0x02000044)).toBe(0x1234);
    expect(ram.u32(0x02000010)).toBe(0x02000040);
    expect(ram.u8(0x02000044)).toBe(0x34);
  });

  test('fuera de rango devuelve null', () => {
    const ram = fakeRam();
    expect(ram.u32(0x01ffffff)).toBeNull();
    expect(ram.u32(0x020000fe)).toBeNull();
    expect(ram.bytes(0x020000f0, 0x20)).toBeNull();
  });
});

describe('resolveChain', () => {
  test('cadena vacía = dirección fija', () => {
    expect(resolveChain(fakeRam(), 0x02000044, [])).toBe(0x02000044);
  });

  test('sigue punteros', () => {
    expect(resolveChain(fakeRam(), 0x02000010, [4])).toBe(0x02000044);
  });

  test('puntero nulo o fuera de la RAM devuelve null', () => {
    const ram = fakeRam();
    expect(resolveChain(ram, 0x02000020, [4])).toBeNull();
    expect(resolveChain(ram, 0x02000030, [0])).toBeNull();
  });
});
