// Las direcciones de una versión sin datos (otro idioma), sacadas del código de su ROM (ADR 0018): las lleva escritas junto a
// funciones que son iguales en todas. Comprobado con las tres versiones que tienen datos y con Negro japonés.
import { type MemoryRegion, MemoryView, type RomReader } from '@ss-link/core';
import { MAX_SPECIES_GEN5 } from '@ss-link/family-pokemon';
import { CodeFinder, fingerprint, inRam, openArm9, openOverlay, type Overlay } from '@ss-link/system-nds';
import { program } from '../game';
import type { VersionAddresses, VersionData } from './index';

/** Una función que usa cada puntero, en qué trozo está, y cuánto hay de su principio a la orden que carga la dirección. */
export const PRINTS = {
  save: { part: 'arm9', load: 0x02, print: 'b510 4c06 6820 2800 d007 6900' },
  game: { part: 'arm9', load: 0x06, print: '1c06 .... .... 481a 9a00 6006 1c30 2103' },
  battle: { part: 'battle', load: 0x02, print: 'b5f8 4e14 4f14 6030 1c1d 6072 823d' },
  /** Esta es la única en ARM. */
  buttons: { part: 'arm9', load: 0x00, print: '0068 e59f 103d e5c4 4000 e580 5040 e5c4' },
} as const;

/** La tabla de los enjambres: el mapa, la especie y los niveles, dos bytes cada cosa, y siempre los mismos niveles. */
export const OUTBREAKS = { count: 17, size: 8, levels: [program.outbreaks.min << 8, program.outbreaks.max] } as const;

const viewOf = ({ base, code }: Overlay) => new MemoryView({ name: 'code', base, size: code.length } satisfies MemoryRegion, code);

function findPointer(part: Overlay, name: keyof typeof PRINTS): number | null {
  const { print, load } = PRINTS[name];
  const view = viewOf(part);
  const finder = new CodeFinder(view);
  const at = finder.only(fingerprint(print));
  if (at === null) return null;
  const order = at + load;
  const pointer = name === 'buttons' ? view.u32(order + 8 + (view.u16(order)! & 0xfff)) : finder.pointerAt(order);
  return pointer !== null && inRam(pointer) && pointer % 4 === 0 ? pointer : null;
}

/** La tabla, o ninguno si no hay justo una de esa forma. */
function findOutbreaks({ code }: Overlay): [map: number, species: number][] {
  const view = new DataView(code.buffer, code.byteOffset, code.byteLength);
  const { count, size, levels } = OUTBREAKS;
  const row = (at: number): [number, number] | null => {
    if (at < 0 || at + size > code.length) return null;
    const [map, species, min, max] = [0, 2, 4, 6].map((o) => view.getUint16(at + o, true));
    return map > 0 && map < program.maps && species > 0 && species <= MAX_SPECIES_GEN5 && min === levels[0] && max === levels[1] ? [map, species] : null;
  };
  const tables: [number, number][][] = [];
  for (let at = 0; at + size <= code.length; at += 2) {
    if (!row(at) || row(at - size)) continue;
    const rows: [number, number][] = [];
    for (let next = row(at); next; next = row(at + rows.length * size)) rows.push(next);
    if (rows.length === count) tables.push(rows);
  }
  return tables.length === 1 ? tables[0] : [];
}

/** Todas las direcciones, o null si falta alguna. Los enjambres pueden faltar. */
async function findAddresses(rom: RomReader): Promise<VersionAddresses | null> {
  const [arm9, battle, field] = await Promise.all([openArm9(rom), openOverlay(rom, program.battleOverlay), openOverlay(rom, program.outbreaks.overlay)]);
  if (!arm9 || !battle) return null;
  const parts = { arm9, battle };
  const [savePointer, gamePointer, battlePointer, buttonsPointer] = (['save', 'game', 'battle', 'buttons'] as const).map((name) =>
    findPointer(parts[PRINTS[name].part], name),
  );
  if (savePointer === null || gamePointer === null || battlePointer === null || buttonsPointer === null) return null;
  return { savePointer, gamePointer, battlePointer, buttonsPointer, outbreaks: field ? findOutbreaks(field) : [] };
}

/** Los datos de esa ROM, que se rellenan solos al encontrarlos. */
export function searchData(rom: RomReader, gameId: string): VersionData & { ready: Promise<boolean> } {
  const data = { gameId, savePointer: 0, gamePointer: 0, battlePointer: 0, buttonsPointer: 0, outbreaks: [] as VersionAddresses['outbreaks'], missing: false };
  const ready = findAddresses(rom).then(
    (found) => {
      if (found) Object.assign(data, found);
      else data.missing = true;
      return found !== null;
    },
    () => {
      data.missing = true;
      return false;
    },
  );
  return Object.assign(data, { ready });
}
