// El reparto de la experiencia (ADR 0044) y el tope de nivel (ADR 0056). Son dos opciones y un solo código: cada una deja su
// dato. El código se queda puesto también apagadas, que es como si no estuviera: un estado guardado a mitad de él lo necesita.
import { isUnavailable, type Unavailable, unavailable } from '@ss-link/core';
import { capFor, type ExpShare, isSharePercent, type Leaders, type LevelCap, type LevelCapInfo } from '@ss-link/family-pokemon';
import { cartridge, program } from '../game';
import { install, sameBytes } from '../patch';
import { type Game, inBlock, steady, u32, view } from '../readers';
import { buildExp, CODE_AT, DATA_AT, dataOf, PRINTS } from './code';
import { leadersIn } from './leaders';

const ROM = 0x0800_0000;

export class GameExp implements ExpShare, LevelCap {
  private readonly leaders: Leaders;
  private state: 'off' | 'installed' | 'unknown' = 'off';
  private percent = 0;
  private limit: number | null = null;

  constructor(private readonly game: Game) {
    this.leaders = leadersIn(game.texts);
    this.badges = steady(game, () => {
      const { badgeFlag } = program.story;
      const flags = inBlock(game, game.version.saveBlock1, program.items.flags.at + (badgeFlag >> 3), 2);
      return flags ? { bits: (flags.getUint16(0, true) >> (badgeFlag & 7)) & 0xff } : 'between';
    });
  }

  share(percent: number): true | Unavailable {
    this.percent = isSharePercent(percent) ? percent : 0;
    return this.update();
  }

  apply(offset: number | null): LevelCapInfo | Unavailable {
    const now = this.badges();
    const info = capFor(this.leaders, isUnavailable(now) ? 0 : now.bits, isUnavailable(now) ? null : offset);
    this.limit = info.limit;
    const can = this.update();
    return can === true ? info : can;
  }

  /** Lo que piden ahora las dos, para los combates en pareja, que reparten aparte. */
  asked = (): { percent: number; cap: number | null } => ({ percent: this.percent, cap: this.limit });

  /** Las medallas de la partida, un bit cada una. */
  private readonly badges: () => { bits: number } | Unavailable;

  private update(): true | Unavailable {
    const data = dataOf(this.percent, this.limit);
    if (this.state === 'off' && (this.percent > 0 || this.limit !== null)) {
      const put = this.put();
      if (put === null) return true; // aún no hay memoria: en el fotograma que viene
      this.state = put ? 'installed' : 'unknown';
    }
    if (this.state === 'unknown') return unavailable(this.game.texts.noExp);
    const now = view(this.game, DATA_AT, data.length)?.raw;
    if (now && !sameBytes(now, data)) this.game.memory.write(this.game.region, DATA_AT, data);
    return true;
  }

  private put(): boolean | null {
    const { functions, namedAt, party } = this.game.version;
    const { bytes, hooks } = buildExp({
      getExp: functions.getExp,
      getMonData: functions.getMonData,
      species: u32(this.game, ROM + cartridge.tables.species),
      curves: u32(this.game, ROM + namedAt.experience),
      party,
    });
    return install(this.game, PRINTS, { address: CODE_AT, bytes }, hooks);
  }
}
