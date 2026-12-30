import { romBytes } from '@ss-link/core';
import { expect, test } from 'vitest';
import { programTails } from './program';
import { cartridge } from './testing';

/** Lo que dice la cabecera de X e Y europeas 1.0. */
const XY = { code: { from: 0x100000, pages: 0x43c, size: 0x43bedc }, data: { from: 0x5a6000, pages: 0x45, size: 0x440c0 }, zeros: 0x76858 };
const tails = (program?: typeof XY) => programTails(romBytes(cartridge({ program })));

test('lo que sobra de la última página del código y de los datos', async () => {
  expect(await tails(XY)).toEqual({ code: { from: 0x53bedc, to: 0x53c000 }, data: { from: 0x660918, to: 0x661000 } });
});

test('si acaba justo en una página no sobra nada, y se empieza en un múltiplo de 4', async () => {
  expect(await tails({ ...XY, code: { from: 0x100000, pages: 2, size: 0x2000 }, zeros: 0x76855 })).toEqual({
    code: { from: 0x102000, to: 0x102000 },
    data: { from: 0x660918, to: 0x661000 },
  });
});

test('null si no cuadra o no es una ROM de 3DS', async () => {
  expect(await tails()).toBeNull();
  expect(await tails({ ...XY, code: { from: 0x100000, pages: 1, size: 0x1001 } })).toBeNull();
  expect(await tails({ ...XY, data: { from: 0x5a6004, pages: 0x45, size: 4 } })).toBeNull();
  expect(await programTails(romBytes(new Uint8Array(0x1000)))).toBeNull();
});
