import { MemoryView, type MemoryPiece } from '@ss-link/core';
import { CodeFinder, fingerprint, inRam, type Overlay } from '@ss-link/system-nds';

export interface ScreenPatch extends MemoryPiece {
  original: Uint8Array;
}

// Overlay 12, estados 3, 5 y 10 de Battle_Run (#99). Los dos primeros salen por
// el epílogo de FRONTIER. En el último se conserva el bloque que suma el récord.
export function playerScreens({ base, code }: Overlay): ScreenPatch[] | null {
  const finder = new CodeFinder(new MemoryView({ name: 'main', base, size: code.length }, code));
  const only = (pattern: string) => finder.only(fingerprint(pattern));
  const a = only('6ae0 2104 4201 d007 4942 5862 2110 4211 d102 2180 4208 d003');
  const b = only('6ae0 2104 4201 d007 494a 5862 2110 4211 d102 2180 4208 d003');
  const c = only('6838 2104 4201 d008 2163 0089 587a 2110 4211 d102 2180 4208 d002 b003 2000 bdf0');
  const record = only('6978 2805 d840 1800 4478 88c0 0400 1400 4487 0074 000a 002e 0052 0074 0052');
  const screen = only('6839 2008 4208 d030 2400 1c3d 1c20');
  if (!a || !b || !c || !record || !screen || !(a < b && b < c && c < record && record < screen)) return null;
  const half = (at: number) => code[at - base] | (code[at - base + 1] << 8);
  for (const [at, pop] of [[a, 0xbd38], [b, 0xbdf8]]) {
    if (!inRam(finder.callAt(at + 24) ?? 0) || half(at + 28) !== 0x2000 || half(at + 30) !== pop) return null;
  }
  if (!inRam(finder.callAt(c + 32) ?? 0)) return null;
  const branch = (at: number, to: number) => {
    const delta = (to - at - 4) / 2;
    return delta < -1024 || delta > 1023 ? null : 0xe000 | (delta & 0x7ff);
  };
  const enter = branch(c + 32, record);
  const exit = branch(screen, c + 26);
  if (!enter || !exit) return null;
  const patch = (address: number, ...words: number[]): ScreenPatch => ({
    address, bytes: new Uint8Array(Uint16Array.from(words).buffer),
    original: code.slice(address - base, address - base + words.length * 2),
  });
  const nop = 0x46c0;
  return [patch(a + 22, nop), patch(b + 22, nop), patch(c + 32, enter, nop), patch(screen, exit)];
}
