import { beforeEach, describe, expect, test } from 'vitest';
import { freeBlocks, largestFree } from './heap';
import { GappyMemory } from './test/memory';

const [ROOT, FIRST, SECOND, INNER] = [0x14000038, 0x14001000, 0x14002000, 0x14003000];
let memory: GappyMemory;

function heap(at: number, id: number, { next = 0, child = 0, free = [] as number[] } = {}) {
  memory.put(at, new Uint8Array(0x400));
  memory.w32(at, 0x45585048);
  memory.w32(at + 0x08, next);
  memory.w32(at + 0x0c, child);
  memory.w32(at + 0x50, id);
  free.forEach((size, i) => {
    const block = at + 0x100 + i * 0x10;
    memory.w32(i ? block - 0x10 + 0x0c : at + 0x24, block);
    memory.w32(block, 0x4652);
    memory.w32(block + 4, size);
  });
}
beforeEach(() => {
  memory = new GappyMemory();
  heap(ROOT, 0, { child: FIRST, free: [999_999] });
  heap(FIRST, 1, { next: SECOND, free: [100, 5000, 300] });
  heap(SECOND, 2, { child: INNER });
  heap(INNER, 3, { free: [64] });
});
const free = (id: number) => largestFree(memory, 'main', ROOT, id);

describe('largestFree: el trozo libre más grande de un montón del juego', () => {
  test('el de cada uno, también los que están dentro de otro', () => {
    expect([free(1), free(3)]).toEqual([5000, 64]);
    expect(freeBlocks(memory, 'main', ROOT, 1)).toEqual([100, 5000, 300]);
  });

  test('lleno, 0; si no está, null', () => {
    expect([free(2), free(9)]).toEqual([0, null]);
  });

  test('lo que no cuadra es null: un montón que no lo es, un trozo que no está libre, una lista que no acaba', () => {
    memory.w32(FIRST + 0x100, 0x5544);
    expect(free(1)).toBeNull();
    heap(FIRST, 1, { next: FIRST });
    expect(free(9)).toBeNull();
    heap(FIRST, 1, { free: [1, 2] });
    memory.w32(FIRST + 0x110 + 0x0c, FIRST + 0x100);
    expect(free(1)).toBeNull();
    memory.w32(ROOT, 0);
    expect(free(3)).toBeNull();
    memory.unmap(ROOT, 0x400);
    expect(free(3)).toBeNull();
  });
});
