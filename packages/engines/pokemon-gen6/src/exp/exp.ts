// El reparto de la experiencia (ADR 0044) y el tope de nivel (ADR 0056). Son dos opciones y un solo código: cada una deja su
// dato. Va en lo que sobra de la última página del código de la propia pieza del combate, unos 3 KB a cero: llega y se va con
// ella, y nadie más la usa. En el final del programa, detrás de `GameCaller`, no cabe.
import { type Unavailable, unavailable } from '@ss-link/core';
import { capFor, type ExpShare, isSharePercent, type Leaders, type LevelCap, type LevelCapInfo } from '@ss-link/family-pokemon';
import { CodeHooks, type Hooks, moduleSegment } from '@ss-link/system-3ds';
import { bytes, follow, type Game, modules, running, started } from '../readers';
import { buildHooks, DATA_AT, DATA_SIZE, dataOf, MARK } from './code';
import { leadersIn } from './leaders';

const ALIGN = 16;

export class GameExp implements ExpShare, LevelCap {
  private readonly hooks: CodeHooks;
  private readonly leaders: Leaders;
  /** Lo último que se buscó: null si ese código no se conoce, y `full` si detrás no cabe el nuestro. */
  private found: Hooks | 'full' | null = null;
  private percent = 0;
  private limit: number | null = null;

  constructor(private readonly game: Game) {
    this.leaders = leadersIn(game.version.programId, game.texts);
    this.hooks = new CodeHooks(game.memory, game.region, { mark: MARK, at: DATA_AT, size: DATA_SIZE });
  }

  share(percent: number): true | Unavailable {
    this.percent = isSharePercent(percent) ? percent : 0;
    return this.update();
  }

  apply(offset: number | null): LevelCapInfo | Unavailable {
    const badges = this.badges();
    const info = capFor(this.leaders, badges ?? 0, badges === null ? null : offset);
    this.limit = info.limit;
    const can = this.update();
    return can === true ? info : can;
  }

  /** El tope que hay ahora, o null. */
  cap = (): number | null => this.limit;

  /** Las medallas de la partida, un bit cada una, o null si no hay partida. */
  private badges(): number | null {
    const { program } = this.game.version;
    const at = running(this.game);
    const data = typeof at === 'number' ? follow(this.game, at + program.gameData) : null;
    return (data && bytes(this.game, data + program.story.blocks.misc.memory + program.story.badges, 1)?.[0]) ?? null;
  }

  /** Pone en el juego lo que piden las dos. Solo hay algo que hacer en un combate. */
  private update(): true | Unavailable {
    const { game, hooks, limit, percent } = this;
    if (started(game) === 'other') return unavailable(game.texts.cannotRead);
    const module = modules(game).get(game.version.program.battle.module);
    const code = module ? moduleSegment(game.memory, game.region, module, 'code') : null;
    const constants = module ? moduleSegment(game.memory, game.region, module, 'constants') : null;
    if (!code || !constants) return (hooks.keep(null, () => null, dataOf(0, null)), true);
    const base = Math.ceil((code.address + code.length) / ALIGN) * ALIGN;
    const data = dataOf(percent, limit);
    if (percent === 0 && limit === null) return (hooks.off(base, data), true);
    const put = hooks.keep(
      code,
      (view) => {
        const built = buildHooks(view, base);
        this.found = built && base + built.block.bytes.length > constants.address ? 'full' : built;
        return this.found === 'full' ? null : this.found;
      },
      data,
    );
    if (put) return true;
    if (this.found === null) return unavailable(game.texts.noExp);
    const taken = this.found === 'full' || hooks.look(base, this.found.block.bytes.length) === 'taken';
    return taken ? unavailable(game.texts.noExpRoom) : true; // si no se ha podido escribir, en el fotograma que viene
  }
}
