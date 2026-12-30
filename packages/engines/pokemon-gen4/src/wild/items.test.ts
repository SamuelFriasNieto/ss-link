import { describe, expect, test } from 'vitest';
import { parseHeldItems } from './items';

/** Los datos de una especie (`a/0/0/2`): el objeto del 50 % en `+12` y el del 5 % en `+14`. */
function personal(common: number, rare: number, length = 44): Uint8Array {
  const out = new Uint8Array(44);
  const dv = new DataView(out.buffer);
  dv.setUint16(12, common, true);
  dv.setUint16(14, rare, true);
  return out.subarray(0, length);
}

describe('parseHeldItems', () => {
  test('el del 50 % y el del 5 %', () => {
    expect(parseHeldItems(personal(155, 156))).toEqual([
      { item: 155, chance: 50 },
      { item: 156, chance: 5 },
    ]);
  });
  test('solo uno de los dos', () => {
    expect(parseHeldItems(personal(0, 156))).toEqual([{ item: 156, chance: 5 }]);
    expect(parseHeldItems(personal(155, 0))).toEqual([{ item: 155, chance: 50 }]);
  });
  test('el mismo en los dos huecos: siempre lo lleva', () => {
    expect(parseHeldItems(personal(234, 234))).toEqual([{ item: 234, chance: 100 }]);
  });
  test('ninguno, o datos cortos', () => {
    expect(parseHeldItems(personal(0, 0))).toEqual([]);
    expect(parseHeldItems(personal(155, 156, 10))).toEqual([]);
  });
});
