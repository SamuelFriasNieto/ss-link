// El reparto de la experiencia (ADR 0044) y el tope de nivel (ADR 0056) a solas. Son dos opciones que cambian la misma cuenta
// del juego, así que comparten el código: cada una deja su dato.
import { type Memory, type Unavailable, unavailable } from '@ss-link/core';
import { capFor, type ExpShare, isSharePercent, type LevelCap, type LevelCapInfo } from '@ss-link/family-pokemon';
import { CALLER_SIZE, CodeHooks, freeMemory, type Hooks, type Overlay } from '@ss-link/system-nds';
import { program } from '../game';
import { ROOM_SIZE } from '../overworld/room';
import { BLOCK_SIZE, buildHooks, DATA_AT, DATA_SIZE, dataOf, type ExpCode, findSites, MARK } from './code';
import { LEADERS } from './leaders';

const NOT_HERE = 'Esta versión del juego no permite cambiar la experiencia';
const NO_ROOM = 'No queda sitio en la memoria del juego para cambiar la experiencia';

export interface ExpDeps {
  memory: Memory;
  region: string;
  /** El código de combate de esta ROM, o null si no lo tiene donde debe. */
  battleCode(): Promise<Overlay | null>;
  /** Las medallas de la partida, un bit cada una, o null si no hay partida. */
  badges(): number | null;
}

export class GameExp implements ExpShare, LevelCap {
  private code: ExpCode | 'reading' | null = 'reading';
  private hooks: Hooks | null = null;
  private readonly keeper: CodeHooks;
  private percent = 0;
  private limit: number | null = null;

  constructor(private readonly deps: ExpDeps) {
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
    const info = capFor(LEADERS, badges ?? 0, badges === null ? null : offset);
    this.limit = info.limit;
    const can = this.update();
    return can === true ? info : can;
  }

  /** Pone en el juego lo que piden las dos. */
  private update(): true | Unavailable {
    const { code, keeper } = this;
    if (code === 'reading') return true; // es leer un archivo: aún no hay ni mapa
    if (!code) return unavailable(NOT_HERE);
    const base = this.place();
    const now = base === null ? null : keeper.look(base, BLOCK_SIZE);
    if (base === null || !now) return true; // el juego aún está arrancando
    if (now === 'taken') return unavailable(NO_ROOM);
    const data = dataOf(this.percent, this.limit);
    if (this.percent === 0 && this.limit === null) {
      keeper.off(base, data);
      return true;
    }
    if (this.hooks?.block.address !== base) this.hooks = buildHooks(code, base);
    keeper.keep(code.sites, this.hooks, data);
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
