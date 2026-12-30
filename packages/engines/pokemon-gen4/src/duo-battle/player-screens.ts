import { findAlternative } from '../patterns';
import { MemoryView, type MemoryPiece } from '@ss-link/core';
import { CodeFinder, inRam, type Overlay } from '@ss-link/system-nds';

export interface ScreenPatch extends MemoryPiece {
  original: Uint8Array;
}

/** Un estado que se salta. */
interface Skipped {
  patch: number;
  epilogue?: { call: number; pop: number };
}

// Trozo 12 en HG/SS, 16 en Platino y 11 en Diamante: estados 3, 5 y 10 de Battle_Run (#99). `patch` es la condición que deja seguir
// en los dos primeros: sin ella salen por el epílogo de FRONTIER. En el último se conserva el bloque que suma el récord: `enter` es
// lo primero que hace tras esa condición, y `exit`, su salida. En Diamante el epílogo no llama a nada y va entero en la huella.
export function playerScreens({ base, code }: Overlay): ScreenPatch[] | null {
  const finder = new CodeFinder(new MemoryView({ name: 'main', base, size: code.length }, code));
  const a = findAlternative<Skipped>(finder, [
    { print: '6ae0 2104 4201 d007 4942 5862 2110 4211 d102 2180 4208 d003', reads: { patch: 22, epilogue: { call: 24, pop: 0xbd38 } } },
    { print: '6ae1 2004 4208 d002 2080 4208 d001 2000 bd70', reads: { patch: 12 } },
  ]);
  const b = findAlternative<Skipped>(finder, [
    { print: '6ae0 2104 4201 d007 494a 5862 2110 4211 d102 2180 4208 d003', reads: { patch: 22, epilogue: { call: 24, pop: 0xbdf8 } } },
    { print: '6ae1 2004 4208 d002 2080 4208 d001 2000 bdf8', reads: { patch: 12 } },
  ]);
  const c = findAlternative<{ enter: number; exit: number; call?: true }>(finder, [
    { print: '6838 2104 4201 d008 2163 0089 587a 2110 4211 d102 2180 4208 d002 b003 2000 bdf0', reads: { enter: 32, exit: 26, call: true } },
    { print: '6839 2004 4208 d002 2080 4208 d002 b004 2000 bdf8 486a 2102', reads: { enter: 20, exit: 14 } },
  ]);
  const record = findAlternative(finder, [{ print: '6978 2805 d840 1800 4478 88c0 0400 1400 4487 0074 000a 002e 0052 0074 0052', reads: 0 }]);
  const screen = findAlternative(finder, [{ print: '6839 2008 4208 d030 2400 1c3d 1c20', reads: 0 }]);
  if (!a || !b || !c || !record || !screen || !(a.at < b.at && b.at < c.at && c.at < record.at && record.at < screen.at)) return null;
  const half = (at: number) => code[at - base] | (code[at - base + 1] << 8);
  for (const {
    at,
    reads: { epilogue },
  } of [a, b]) {
    if (
      epilogue &&
      (!inRam(finder.callAt(at + epilogue.call) ?? 0) || half(at + epilogue.call + 4) !== 0x2000 || half(at + epilogue.call + 6) !== epilogue.pop)
    )
      return null;
  }
  if (c.reads.call && !inRam(finder.callAt(c.at + c.reads.enter) ?? 0)) return null;
  const branch = (at: number, to: number) => {
    const delta = (to - at - 4) / 2;
    return delta < -1024 || delta > 1023 ? null : 0xe000 | (delta & 0x7ff);
  };
  const enter = branch(c.at + c.reads.enter, record.at);
  const exit = branch(screen.at, c.at + c.reads.exit);
  if (!enter || !exit) return null;
  const patch = (address: number, ...words: number[]): ScreenPatch => ({
    address,
    bytes: new Uint8Array(Uint16Array.from(words).buffer),
    original: code.slice(address - base, address - base + words.length * 2),
  });
  const nop = 0x46c0;
  return [patch(a.at + a.reads.patch, nop), patch(b.at + b.reads.patch, nop), patch(c.at + c.reads.enter, enter, nop), patch(screen.at, exit)];
}
