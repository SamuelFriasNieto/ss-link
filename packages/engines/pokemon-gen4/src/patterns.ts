import type { MemoryPiece, MemoryView } from '@ss-link/core';
import { type CodeFinder, fingerprint } from '@ss-link/system-nds';

export interface Alternative<T> {
  print: string;
  reads: T;
}

/** En orden de preferencia. Una huella ambigua no identifica una función. */
export function findAlternative<T>(finder: CodeFinder, options: readonly Alternative<T>[], where?: (at: number, reads: T) => boolean) {
  for (const { print, reads } of options) {
    const at = finder.only(fingerprint(print), where && ((address) => where(address, reads)));
    if (at !== null) return { at, reads };
  }
  return null;
}

/** Al recuperar un estado ya se sabe dónde mirar. */
export function alternativeAt<T extends Alternative<unknown>>(view: MemoryView, at: number, options: readonly T[]) {
  return options.find(({ print }) => {
    const words = fingerprint(print);
    return view.contains(at, words.length * 2) && words.every((word, i) => word === null || view.u16(at + i * 2) === word);
  });
}

/** Qué se escribe donde aparece la huella, o `at` bytes más allá. */
export interface Patch {
  print: string;
  bytes: Uint8Array;
  at?: number;
}

/** Resolver todos los sitios antes de entregar una sola escritura al emulador. */
export function patches(finder: CodeFinder, changes: readonly Patch[]): MemoryPiece[] | null {
  const result: MemoryPiece[] = [];
  for (const { print, bytes, at = 0 } of changes) {
    const address = finder.only(fingerprint(print));
    if (address === null) return null;
    result.push({ address: address + at, bytes });
  }
  return result;
}
