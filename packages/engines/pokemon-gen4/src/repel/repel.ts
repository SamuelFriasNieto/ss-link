// El repelente constante (ADR 0065): solo cambia datos, nunca código. Se mira en cada fotograma cómo está el juego en vez
// de fiarse de lo que se hizo, porque un estado guardado puede traerlo de otra manera.
import { type Unavailable, unavailable } from '@ss-link/core';
import type { Repel, RepelMode } from '@ss-link/family-pokemon';
import type { RepelProgram } from '../game';
import { ENCOUNTERS, TABLE } from '../wild/encounters';
import { SINNOH } from '../wild/sinnoh-table';

/**
 * En la tabla de salvajes cargada, las tasas de hierba (y cuevas) y de Surf: a cero, el juego no busca ningún encuentro al
 * andar. `levels`: dónde están los niveles, que dicen de qué mapa es la tabla (el juego puede cambiarle las especies).
 */
const SHAPES = {
  johto: { size: ENCOUNTERS.size, rates: [TABLE.landRate, TABLE.surfRate], width: 1, levels: levelsAt(ENCOUNTERS.levels, 12, 1).concat(levelsAt(TABLE.surf, 5, 4), levelsAt(TABLE.surf + 1, 5, 4)) },
  sinnoh: { size: SINNOH.size, rates: [SINNOH.landRate, SINNOH.surf], width: 4, levels: levelsAt(SINNOH.land, 12, 8).concat(levelsAt(SINNOH.surf + 4, 5, 8), levelsAt(SINNOH.surf + 5, 5, 8)) },
} as const;

function levelsAt(from: number, count: number, step: number): number[] {
  return Array.from({ length: count }, (_, i) => from + i * step);
}

/** Los pasos que se dejan puestos: con uno, el siguiente saca el aviso de que se ha acabado. */
const STEPS = 2;
const NOT_HERE = 'Esta versión del juego no permite el repelente constante';

type Read = (address: number, length: number) => Uint8Array | null;

export interface RepelDeps {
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

export class GameRepel implements Repel {
  private mode: RepelMode = 'off';
  /** Los pasos que hay son nuestros, no de un Repelente del jugador. */
  private holding = false;
  /** La última tabla a la que se le quitaron las tasas, como estaba. */
  private last: Uint8Array | null = null;
  private readonly shape: (typeof SHAPES)[keyof typeof SHAPES];

  constructor(
    private readonly program: RepelProgram,
    private readonly deps: RepelDeps,
  ) {
    this.shape = SHAPES[program.wildTable as keyof typeof SHAPES];
  }

  /** Al andar no sale ningún salvaje: tampoco los de la pareja. */
  blocksAll = (): boolean => this.mode === 'all';

  apply(mode: RepelMode): true | Unavailable {
    this.mode = 'off';
    if (this.deps.unknown()) return unavailable(NOT_HERE);
    this.mode = mode;
    const field = this.deps.field();
    if (!field) return true;
    this.keepRates(field, mode === 'all');
    // La partida solo se toca con el mapa libre: el juego podría estar guardándola.
    if (!field.busy) this.keepSteps(mode === 'weak');
    return true;
  }

  /** Esa tabla cargada en ese mapa, con las tasas del juego aunque ahora estén a cero. No cambia la que se le da. */
  original(table: Uint8Array, map: number): Uint8Array {
    const { rates, width } = this.shape;
    if (rates.every((at) => this.rate(table, at) !== 0)) return table;
    const source = [this.deps.romTable(map), this.last].find((t) => t && this.sameTable(t, table));
    if (!source || rates.every((at) => this.rate(table, at) !== 0 || this.rate(source, at) === 0)) return table;
    const whole = table.slice();
    for (const at of rates) if (this.rate(table, at) === 0) whole.set(source.subarray(at, at + width), at);
    return whole;
  }

  private keepRates({ at: field, map }: { at: number; map: number }, none: boolean): void {
    const pointer = this.deps.read(field + this.program.field.events, 4);
    const events = pointer?.length === 4 ? u32(pointer, 0) : 0;
    const { rates, width, size } = this.shape;
    const address = events + this.program.eventsEncounters;
    const table = events ? this.deps.read(address, size) : null;
    if (table?.length !== size) return;
    const whole = this.original(table, map);
    if (none && rates.some((at) => this.rate(table, at) !== 0)) this.last = whole.slice();
    for (const at of rates) {
      const wanted = none ? new Uint8Array(width) : whole.slice(at, at + width);
      if (wanted.some((b, i) => b !== table[at + i])) this.deps.write(address + at, wanted);
    }
  }

  private keepSteps(on: boolean): void {
    if (!on && !this.holding) return;
    const block = this.deps.block();
    const at = block === null ? null : repelSteps(this.program, block, this.deps.read);
    const steps = at === null ? undefined : this.deps.read(at, 1)?.[0];
    if (at === null || steps === undefined) return;
    if (on) {
      if (steps < STEPS) this.deps.write(at, Uint8Array.of(STEPS));
      this.holding ||= steps <= STEPS;
      return;
    }
    // Más pasos son de un Repelente que se ha usado después.
    if (steps > 0 && steps <= STEPS) this.deps.write(at, Uint8Array.of(0));
    this.holding = false;
  }

  private rate = (table: Uint8Array, at: number): number => (this.shape.width === 4 ? u32(table, at) : table[at]);
  private sameTable = (a: Uint8Array, b: Uint8Array): boolean => this.shape.levels.every((at) => a[at] === b[at]);
}

const u32 = (bytes: Uint8Array, at: number): number => new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(at, true);
