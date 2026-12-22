import { MemoryView } from '@ss-link/core';
import { describe, expect, test } from 'vitest';
import { openBag, POCKET } from './bag';

const BASE = 0x02000000;
const VIEW = 0x02300100;
const BAG = 0x0227c92c;
/** Dónde empieza cada bolsillo dentro de la mochila del juego, en el orden en que los enseña. */
const OFFSETS = [0, 0x520, 0x6c0, 0x35c, 0x5c0, 0x4f0, 0x720, 0x294];

/** La memoria del juego con la mochila abierta: los ocho bolsillos, apuntados uno detrás de otro. */
function memory(offsets = OFFSETS) {
  const ram = new Uint8Array(0x400000);
  const dv = new DataView(ram.buffer);
  offsets.forEach((offset, i) => {
    dv.setUint32(VIEW - BASE + i * 12, BAG + offset, true);
    ram[VIEW - BASE + i * 12 + 8] = i;
  });
  dv.setUint16(BAG - BASE + 0x35c, 378, true);
  dv.setUint16(BAG - BASE + 0x294, 468, true);
  return { view: new MemoryView({ name: 'main', base: BASE, size: ram.length }, ram), dv };
}

describe('la mochila, según el juego', () => {
  test('abierta, cada bolsillo se lee por donde dice él', () => {
    const bag = openBag(memory().view, 101);
    expect([POCKET.machines, POCKET.key, POCKET.items].map((p) => bag?.(p))).toEqual([[378], [468], []]);
  });

  test('cerrada, no hay nada que leer', () => {
    expect(openBag(new MemoryView({ name: 'main', base: BASE, size: 0x400000 }, new Uint8Array(0x400000)), 101)).toBeNull();
  });

  test('algo que se parece, pero con los bolsillos repetidos o muy lejos unos de otros, no es la mochila', () => {
    expect(openBag(memory(OFFSETS.map(() => 0)).view, 101)).toBeNull();
    expect(openBag(memory(OFFSETS.map((_, i) => i * 0x1000)).view, 101)).toBeNull();
  });
});
