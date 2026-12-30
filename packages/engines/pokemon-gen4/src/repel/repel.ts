// El repelente constante en la 4.ª generación (ADR 0065): dónde está cada dato que cambia el de la familia.
import type { Locale } from '@ss-link/core';
import { GameRepel as FamilyRepel } from '@ss-link/family-pokemon';
import type { RepelProgram } from '../game';
import { ENCOUNTERS, TABLE } from '../wild/encounters';
import { SINNOH } from '../wild/sinnoh-table';

/**
 * En la tabla de salvajes cargada, las tasas de hierba (y cuevas) y de Surf: a cero, el juego no busca ningún encuentro al
 * andar. `same`: dónde están los niveles, que dicen de qué mapa es la tabla (el juego puede cambiarle las especies).
 */
const SHAPES = {
  johto: {
    size: ENCOUNTERS.size,
    rates: [TABLE.landRate, TABLE.surfRate],
    width: 1,
    same: levelsAt(ENCOUNTERS.levels, 12, 1).concat(levelsAt(TABLE.surf, 5, 4), levelsAt(TABLE.surf + 1, 5, 4)),
  },
  sinnoh: {
    size: SINNOH.size,
    rates: [SINNOH.landRate, SINNOH.surf],
    width: 4,
    same: levelsAt(SINNOH.land, 12, 8).concat(levelsAt(SINNOH.surf + 4, 5, 8), levelsAt(SINNOH.surf + 5, 5, 8)),
  },
} as const;

function levelsAt(from: number, count: number, step: number): number[] {
  return Array.from({ length: count }, (_, i) => from + i * step);
}

type Read = (address: number, length: number) => Uint8Array | null;

export interface RepelDeps {
  locale: Locale;
  read: Read;
  write(address: number, bytes: Uint8Array): boolean;
  /** El mapa en marcha, ya comprobado, o null. `busy`: hay una tarea del mapa (un menú, un diálogo, guardar…). */
  field(): { at: number; map: number; busy: boolean } | null;
  /** Esta versión no se reconoce. */
  unknown(): boolean;
  /** El principio del bloque de la partida, o null si no se sabe. */
  block(): number | null;
  /** La tabla de ese mapa en la ROM, o null si no tiene o aún no se ha leído. */
  romTable(map: number): Uint8Array | null;
}

/** Dónde están en la memoria los pasos que le quedan al Repelente, o null si la partida no cuadra. */
export function repelSteps({ repel, wildSpecial }: Pick<RepelProgram, 'repel' | 'wildSpecial'>, block: number, read: Read): number | null {
  if (repel.at !== undefined) return block + repel.at + repel.offset;
  if (!wildSpecial) return null;
  const { pages } = wildSpecial;
  const page = read(block + pages.at + repel.part * pages.size, pages.size);
  if (page?.length !== pages.size || u32(page, 0) !== repel.part) return null;
  return block + pages.data + u32(page, pages.location) + repel.offset;
}

export class GameRepel extends FamilyRepel {
  constructor(program: RepelProgram, deps: RepelDeps) {
    const { locale, read, write, unknown } = deps;
    super(SHAPES[program.wildTable as keyof typeof SHAPES], {
      locale,
      read,
      write,
      unknown,
      field() {
        const field = deps.field();
        const pointer = field && read(field.at + program.field.events, 4);
        const events = pointer?.length === 4 ? u32(pointer, 0) : 0;
        return field && { map: field.map, busy: field.busy, table: events ? events + program.eventsEncounters : null };
      },
      steps() {
        const block = deps.block();
        return block === null ? null : repelSteps(program, block, read);
      },
      romTables(map) {
        const table = deps.romTable(map);
        return table ? [table] : [];
      },
    });
  }
}

const u32 = (bytes: Uint8Array, at: number): number => new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(at, true);
