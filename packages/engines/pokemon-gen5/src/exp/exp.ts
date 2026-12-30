// El reparto de la experiencia (ADR 0044) y el tope de nivel (ADR 0056) a solas. Son dos opciones que cambian la misma cuenta
// del juego, así que comparten el código: cada una deja su dato.
import { type Memory, type MemoryPiece, type Unavailable, unavailable } from '@ss-link/core';
import { capFor, type ExpShare, isSharePercent, type Leaders, shareFactor, type LevelCap, type LevelCapInfo } from '@ss-link/family-pokemon';
import { CALLER_SIZE, CodeHooks, freeMemory, type Hooks, type HookSite, type Overlay } from '@ss-link/system-nds';
import { program } from '../game';
import { ROOM_SIZE } from '../overworld/room';
import { BLOCK_SIZE, buildHooks, DATA_AT, DATA_SIZE, dataOf, type ExpCode, findSites, MARK } from './code';
import { leadersIn } from './leaders';
import type { Texts } from '../texts';

export interface ExpDeps {
  memory: Memory;
  region: string;
  texts: Texts;
  /** El código de combate de esta ROM, o null si no lo tiene donde debe. */
  battleCode(): Promise<Overlay | null>;
  /** Las medallas de la partida, un bit cada una, o null si no hay partida. */
  badges(): number | null;
  /** Si no se sabe dónde está la partida en esta versión: sin medallas no hay tope. */
  unknown?(): boolean;
}

/** En un combate en pareja (ADR 0038): el sitio donde se da la experiencia, que pasa a apuntarla. Va con los del reparto. */
export interface PairHook {
  site: HookSite;
  jump: MemoryPiece;
}

export class GameExp implements ExpShare, LevelCap {
  private code: ExpCode | 'reading' | null = 'reading';
  private hooks: Hooks | null = null;
  private readonly keeper: CodeHooks;
  private readonly leaders: Leaders;
  private percent = 0;
  private limit: number | null = null;
  private pair: PairHook | null = null;

  constructor(private readonly deps: ExpDeps) {
    this.leaders = leadersIn(deps.texts);
    this.keeper = new CodeHooks(deps.memory, deps.region, { mark: MARK, at: DATA_AT, size: DATA_SIZE });
    deps.battleCode().then(
      (overlay) => (this.code = overlay && findSites(overlay)),
      () => (this.code = null),
    );
  }

  share(percent: number): true | Unavailable {
    this.percent = isSharePercent(percent) ? percent : 0;
    return this.update();
  }

  apply(offset: number | null): LevelCapInfo | Unavailable {
    const badges = this.deps.badges();
    const info = capFor(this.leaders, badges ?? 0, badges === null ? null : offset);
    this.limit = info.limit;
    const can = this.update();
    if (this.deps.unknown?.()) return unavailable(this.deps.texts.cannotRead);
    return can === true ? info : can;
  }

  /** Mientras dura un combate en pareja, el código está puesto aunque no se pida nada. */
  inPair(hook: PairHook | null): void {
    this.pair = hook;
    if (hook) this.update();
  }

  /** La parte y el tope de esta partida, como los lee el código. */
  mine(): { share: number; cap: number } {
    return { share: shareFactor(this.percent), cap: this.limit ?? 0 };
  }

  /** Dónde lee el código sus datos, o null si aún no hay memoria libre. */
  dataAt(): number | null {
    const base = this.place();
    return base === null ? null : base + DATA_AT;
  }

  /** Si el código del combate de esta ROM no es el que se conoce. */
  missing = (): boolean => this.code === null;

  /** Pone en el juego lo que piden las dos. */
  private update(): true | Unavailable {
    const { code, keeper } = this;
    if (code === 'reading') return true; // es leer un archivo: aún no hay ni mapa
    if (!code) return unavailable(this.deps.texts.noExp);
    const base = this.place();
    const now = base === null ? null : keeper.look(base, BLOCK_SIZE);
    if (base === null || !now) return true; // el juego aún está arrancando
    if (now === 'taken') return unavailable(this.deps.texts.noExpRoom);
    const data = dataOf(this.percent, this.limit);
    const { pair } = this;
    if (!pair && this.percent === 0 && this.limit === null) {
      keeper.off(base, data);
      return true;
    }
    if (this.hooks?.block.address !== base) this.hooks = buildHooks(code, base);
    if (pair) keeper.keep({ ...code, sites: [...code.sites, pair.site] }, { ...this.hooks, sites: [...this.hooks.sites, pair.jump] }, data);
    else keeper.keep(code, this.hooks, data);
    return true;
  }

  /** Al final de la memoria libre, delante de lo del mapa. */
  private place(): number | null {
    const { memory, region } = this.deps;
    const free = freeMemory((address) => memory.read(region, { address, length: 4 })?.u32(address) ?? null, program.map);
    const base = ((free?.to ?? 0) - CALLER_SIZE - ROOM_SIZE - BLOCK_SIZE) & ~0xf;
    return free && base >= free.from ? base : null;
  }
}
