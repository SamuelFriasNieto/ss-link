// El repelente constante (ADR 0065), igual en todos los motores: solo cambia datos, nunca código. Se mira en cada fotograma
// cómo está el juego en vez de fiarse de lo que se hizo, porque un estado guardado puede traerlo de otra manera.
import { type Locale, type Unavailable, unavailable } from '@ss-link/core';
import type { Repel, RepelMode } from './capabilities';
import { texts } from './texts';

/** Los pasos que se dejan puestos: con uno, el siguiente saca el aviso de que se ha acabado. */
const STEPS = 2;

/** La tabla de salvajes que el juego tiene cargada. */
export interface WildTableShape {
  size: number;
  /** Dónde están las tasas de lo que sale al andar, de `width` bytes: a cero, el juego no busca ningún encuentro. */
  rates: readonly number[];
  width: number;
  /** Los bytes que dicen de qué mapa es: los que el juego no cambia. */
  same: readonly number[];
}

export interface GameRepelDeps {
  /** En qué idioma se dice por qué no se puede. */
  locale: Locale;
  read(address: number, length: number): Uint8Array | null;
  write(address: number, bytes: Uint8Array): boolean;
  /**
   * El mapa en marcha, ya comprobado, o null. `busy`: hay una tarea del mapa (un menú, un diálogo, guardar…). `table`: dónde
   * está la tabla cargada, o null si no la hay.
   */
  field(): { map: number; busy: boolean; table: number | null } | null;
  /** Esta versión no se reconoce. */
  unknown(): boolean;
  /** Dónde lleva la partida los pasos que le quedan al Repelente, un byte, o null si no se sabe. */
  steps(): number | null;
  /** Las tablas de ese mapa en la ROM: ninguna si no tiene o aún no se han leído. */
  romTables(map: number): readonly Uint8Array[];
}

export class GameRepel implements Repel {
  private mode: RepelMode = 'off';
  /** Los pasos que hay son nuestros, no de un Repelente del jugador. */
  private holding = false;
  /** La última tabla a la que se le quitaron las tasas, como estaba. */
  private last: Uint8Array | null = null;

  constructor(
    private readonly shape: WildTableShape,
    private readonly game: GameRepelDeps,
  ) {}

  /** Al andar no sale ningún salvaje: tampoco los de la pareja. */
  blocksAll = (): boolean => this.mode === 'all';

  apply(mode: RepelMode): true | Unavailable {
    this.mode = 'off';
    if (this.game.unknown()) return unavailable(texts[this.game.locale].noRepel);
    this.mode = mode;
    const field = this.game.field();
    if (!field) return true;
    this.keepRates(field, mode === 'all');
    // La partida solo se toca con el mapa libre: el juego podría estar guardándola.
    if (!field.busy) this.keepSteps(mode === 'weak');
    return true;
  }

  /** Esa tabla cargada en ese mapa, con las tasas del juego aunque ahora estén a cero. No cambia la que se le da. */
  original(table: Uint8Array, map: number): Uint8Array {
    const { rates, width, same } = this.shape;
    const off = rates.filter((at) => this.isZero(table, at));
    if (off.length === 0) return table;
    const source = [...this.game.romTables(map), this.last].find((t) => t && same.every((at) => t[at] === table[at]));
    if (!source || off.every((at) => this.isZero(source, at))) return table;
    const whole = table.slice();
    for (const at of off) whole.set(source.subarray(at, at + width), at);
    return whole;
  }

  private keepRates({ map, table: address }: { map: number; table: number | null }, none: boolean): void {
    const { rates, width, size } = this.shape;
    const table = address === null ? null : this.game.read(address, size);
    if (address === null || table?.length !== size) return;
    const whole = this.original(table, map);
    if (none && rates.some((at) => !this.isZero(table, at))) this.last = whole.slice();
    for (const at of rates) {
      const wanted = none ? new Uint8Array(width) : whole.slice(at, at + width);
      if (wanted.some((b, i) => b !== table[at + i])) this.game.write(address + at, wanted);
    }
  }

  private keepSteps(on: boolean): void {
    if (!on && !this.holding) return;
    const at = this.game.steps();
    const steps = at === null ? undefined : this.game.read(at, 1)?.[0];
    if (at === null || steps === undefined) return;
    if (on) {
      if (steps < STEPS) this.game.write(at, Uint8Array.of(STEPS));
      this.holding ||= steps <= STEPS;
      return;
    }
    // Más pasos son de un Repelente que se ha usado después.
    if (steps > 0 && steps <= STEPS) this.game.write(at, Uint8Array.of(0));
    this.holding = false;
  }

  private isZero = (table: Uint8Array, at: number): boolean => table.subarray(at, at + this.shape.width).every((b) => b === 0);
}
