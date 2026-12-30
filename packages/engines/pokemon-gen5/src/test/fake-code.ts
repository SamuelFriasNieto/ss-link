// Una ROM de mentira con el código del que se sacan las direcciones de una versión sin datos (ADR 0018).
import type { RomReader } from '@ss-link/core';
import { ARM9_PREFIX, overlayRom, withArm9 } from '@ss-link/system-nds/testing';
import { program } from '../game';
import { loadVersions, type VersionAddresses } from '../versions';
import { OUTBREAKS, PRINTS } from '../versions/search';

const [ARM9, BATTLE, OUTBREAKS_AT] = [0x02004000, 0x021b60c0, 0x02187ec0];
type Name = keyof typeof PRINTS | 'outbreaks';
export type RomParts = Record<'arm9' | 'battle' | 'outbreaks', Uint8Array>;
export const FOUND: VersionAddresses = loadVersions()[1];

/** Cada trozo del juego, con las huellas y sus constantes. `without`: sin una. `twice`: con una repetida. */
export function romParts(found: VersionAddresses = FOUND, { without, twice }: { without?: Name; twice?: Name } = {}): RomParts {
  const parts: RomParts = { arm9: new Uint8Array(0x800), battle: new Uint8Array(0x400), outbreaks: new Uint8Array(0x800) };
  const put = (name: keyof typeof PRINTS, value: number, at: number) => {
    const { print, load, part } = PRINTS[name];
    const view = new DataView(parts[part].buffer);
    print.split(' ').forEach((half, i) => half !== '....' && view.setUint16(at + i * 2, parseInt(half, 16), true));
    const order = view.getUint16(at + load, true);
    view.setUint32(name === 'buttons' ? at + load + 8 + (order & 0xfff) : ((at + load + 4) & ~3) + (order & 0xff) * 4, value, true);
  };
  const copies = (name: Name) => (name === without ? [] : name === twice ? [0, 0x100] : [0]);
  const all = [
    ['save', found.savePointer, 0x20],
    ['game', found.gamePointer, 0x200],
    ['battle', found.battlePointer, 0x20],
    ['buttons', found.buttonsPointer, 0x400],
  ] as const;
  for (const [name, value, at] of all) for (const more of copies(name)) put(name, value, at + more);
  // Detrás del final hay otra tabla del juego, que no es de la misma forma.
  for (const more of copies('outbreaks')) {
    parts.outbreaks.set(
      new Uint8Array(Uint16Array.from(found.outbreaks.flatMap(([map, species]) => [map, species, ...OUTBREAKS.levels])).buffer),
      0x102 + more * 2,
    );
    parts.outbreaks.set([0x14, 0x0a, 0x14, 0x0a, 0x05, 0x0f, 0xfb, 0x05], 0x102 + more * 2 + found.outbreaks.length * 8);
  }
  return parts;
}

export function codeRom({ arm9, battle, outbreaks }: RomParts): RomReader {
  const overlays = overlayRom([
    { id: program.outbreaks.overlay, base: OUTBREAKS_AT, file: outbreaks },
    { id: program.battleOverlay, base: BATTLE, file: battle },
  ]);
  const rom = withArm9(overlays, arm9, { load: ARM9 - ARM9_PREFIX });
  return { read: async (o, n) => rom.slice(o, o + n) };
}
