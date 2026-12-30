import { type Memory, MemoryView } from '@ss-link/core';
import { describe, expect, test } from 'vitest';
import { CALLER_SIZE, GameCaller } from './game-call';
import { runThumb } from './testing';

// Lo demás de `GameCaller` se prueba en `pokemon-gen4`, con su juego de mentira.
const BASE = 0x02000000;
const AREA = { freeFrom: 0x02000100, freeTo: 0x02000104, ram: { from: BASE, to: BASE + 0x10000 } };
const TASK = 0x02001000;
const WORK = 0x02002000;
const ORIGINAL = 0x02003001;
const CREATE = 0x02004000;
const CHARACTER = 0x02005000;

function world() {
  const raw = new Uint8Array(0x10000);
  const view = new DataView(raw.buffer);
  const r = (at: number) => view.getUint32(at - BASE, true);
  const w = (at: number, value: number) => view.setUint32(at - BASE, value, true);
  const memory = {
    regions: () => [{ name: 'main', base: BASE, size: raw.length }],
    read: (_: string, part?: { address: number; length: number }) => {
      const { address, length } = part ?? { address: BASE, length: raw.length };
      return new MemoryView({ name: 'main', base: address, size: length }, raw.slice(address - BASE, address - BASE + length));
    },
    write: (_: string, address: number, bytes: Uint8Array) => void raw.set(bytes, address - BASE),
  } as unknown as Memory;
  w(AREA.freeFrom, 0x02008000);
  w(AREA.freeTo, 0x02009000);
  w(TASK + 20, ORIGINAL);
  const step = () => {
    const regs = new Uint32Array(16);
    [regs[0], regs[1], regs[13]] = [TASK, WORK, BASE + 0xff00];
    runThumb(
      {
        r: regs,
        load16: (a) => view.getUint16(a - BASE, true),
        load32: r,
        store32: w,
        calls: new Map([
          [CREATE, () => CHARACTER],
          [ORIGINAL - 1, () => {}],
        ]),
      },
      r(TASK + 20),
    );
  };
  return { r, w, memory, step };
}

describe('GameCaller: las marcas de lo que crea', () => {
  test('las pone en sus dos palabras de marcas, sin quitar las que ya tenía', () => {
    const { r, w, memory, step } = world();
    w(CHARACTER, 1);
    w(CHARACTER + 4, 2);
    expect(new GameCaller(memory, 'main', AREA).start(TASK, { func: CREATE, args: [], tag: { id: 232, flags: 0x80, more: 0x100000 } })).toBe(true);
    step();
    expect([r(CHARACTER), r(CHARACTER + 4), r(CHARACTER + 8)]).toEqual([0x81, 0x100002, 232]);
  });

  test('sin segundas marcas, esa palabra se queda como estaba', () => {
    const { r, w, memory, step } = world();
    w(CHARACTER + 4, 0xabc);
    new GameCaller(memory, 'main', AREA).start(TASK, { func: CREATE, args: [], tag: { id: 232, flags: 0x80 } });
    step();
    expect(r(CHARACTER + 4)).toBe(0xabc);
  });

  test('cabe todo en lo que dice que ocupa', () => {
    const { r, memory, step } = world();
    new GameCaller(memory, 'main', AREA).start(TASK, { func: CREATE, args: [1, 2, 3, 4, 5, 6, 7], tag: { id: 1, flags: 1, more: 1 } });
    expect(r(0x02009000 - CALLER_SIZE - 4)).toBe(0);
    expect(r(0x02009000)).toBe(0);
    expect(step).not.toThrow();
  });
});
