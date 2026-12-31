// Cuánta memoria le queda a un juego de 3DS en uno de sus montones (los `ExpHeap` de Nintendo, `nn::fnd`): si una función
// suya no la consigue, el juego se para. La forma es la que describe RE-DEX (MIT, github.com/Recoi1/RE-DEX, `heap.rs`).
import type { Memory } from '@ss-link/core';

const HEAP = { mark: 0x45585048, next: 0x08, child: 0x0c, free: 0x24, id: 0x50, size: 0x54 } as const; // "EXPH"
const BLOCK = { mark: 0x4652, size: 0x04, next: 0x0c, length: 0x10 } as const; // "FR"
/** Muchos más de los que se han visto (unos 100 montones y unos cientos de trozos): si no acaba, no es una lista. */
const [MAX_HEAPS, MAX_BLOCKS] = [4096, 20_000];

/** El trozo libre más grande del montón `id`, en bytes; 0 si está lleno, y null si no está o algo no cuadra. */
export function largestFree(memory: Memory, region: string, root: number, id: number): number | null {
  return freeBlocks(memory, region, root, id)?.reduce((a, b) => Math.max(a, b), 0) ?? null;
}

/** Lo que mide cada trozo libre del montón `id`, o null como `largestFree`. `root`: el primer montón, del que cuelgan los demás. */
export function freeBlocks(memory: Memory, region: string, root: number, id: number): number[] | null {
  const pending = [root];
  for (let heaps = 0; pending.length > 0; heaps++) {
    const at = pending.pop()!;
    const heap = heaps < MAX_HEAPS ? memory.read(region, { address: at, length: HEAP.size }) : null;
    if (heap?.u32(at) !== HEAP.mark) return null;
    if (heap.u32(at + HEAP.id) === id) return blocksIn(memory, region, heap.u32(at + HEAP.free)!);
    for (const more of [HEAP.child, HEAP.next]) {
      const to = heap.u32(at + more);
      if (to) pending.push(to);
    }
  }
  return null;
}

function blocksIn(memory: Memory, region: string, first: number): number[] | null {
  const sizes: number[] = [];
  let at = first;
  for (let blocks = 0; at !== 0; blocks++) {
    const block = blocks < MAX_BLOCKS ? memory.read(region, { address: at, length: BLOCK.length }) : null;
    if (!block || (block.u32(at)! & 0xffff) !== BLOCK.mark) return null;
    sizes.push(block.u32(at + BLOCK.size)!);
    at = block.u32(at + BLOCK.next)!;
  }
  return sizes;
}
