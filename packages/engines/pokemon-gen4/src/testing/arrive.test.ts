import { expect, test } from 'vitest';
import { dataFor, type Game } from '../game';
import { crc16, lastSaved } from '../story/cartridge';
import { arriveAt } from './arrive';

const HALF = 0x40000;
const PT = dataFor('platinum');
const SIZE = PT.cartridgeSize!;
const HEADER = PT.blockHeader!;
const FLAGS = PT.varsFlags!.at - HEADER + PT.varsFlags!.vars * 2;
const place = { map: 344, x: 201, y: 750, facing: 3, flag: 0x966, trainer: 4 };

/** Un cartucho de Platino con dos guardados: el primero, el último. */
function cartridge() {
  const sram = new Uint8Array(0x80000).fill(0xff);
  const dv = new DataView(sram.buffer);
  [2, 1].forEach((count, i) => {
    const at = i * HALF;
    const end = at + SIZE;
    sram.fill(0, at, end);
    sram[at + FLAGS + ((1360 + 4) >> 3)] = 0xff;
    dv.setUint32(end - 20, count, true);
    dv.setUint32(end - 12, SIZE, true);
    dv.setUint16(end - 2, crc16(sram.subarray(at, end - 20)), true);
  });
  return sram;
}

test('la copia continúa en esa casilla, con el entrenador sin vencer y las cuentas del guardado bien', () => {
  const before = cartridge();
  const out = arriveAt(before, PT, place);
  const dv = new DataView(out.buffer);
  const special = PT.saveLayout.location - HEADER + 3 * 20;
  expect([0, 4, 8, 12, 16].map((o) => dv.getInt32(special + o, true))).toEqual([344, -1, 201, 750, 3]);
  expect(out[FLAGS + (0x966 >> 3)] & (1 << (0x966 & 7))).not.toBe(0);
  expect(out[FLAGS + (1364 >> 3)]).toBe(0xff & ~(1 << (1364 & 7)));
  expect(dv.getUint16(SIZE - 2, true)).toBe(crc16(out.subarray(0, SIZE - 20)));
  expect(before).toEqual(cartridge()); // la que se le pasa no cambia
  // Solo se toca el último guardado.
  expect(out.subarray(HALF)).toEqual(before.subarray(HALF));
});

test('una partida sin ningún guardado que cuadre no vale', () => {
  expect(() => arriveAt(new Uint8Array(0x80000), PT, place)).toThrow(/guardad/);
  expect(lastSaved(new Uint8Array(0x80000), PT as Game)).toBeNull();
});
