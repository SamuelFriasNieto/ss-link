// Cuánta experiencia le toca a cada uno en un combate en pareja (ADR 0038). En el modo por conexión el juego no la da, así
// que se calcula aquí con sus mismas reglas. Quién ha participado se sabe por las órdenes del combate, que pasan todas por
// la app: en los dos juegos, las mismas y en el mismo orden.
import type { StatSet } from '@ss-link/family-pokemon';
import { benchExp } from '../exp-share/code';
import { type GamePacket, PACKET } from './wire';

/** Lo que da una especie al debilitarla. */
export interface Yield {
  exp: number;
  evs: StatSet;
}
export interface Foe {
  species: number;
  level: number;
}
/** Uno de los que luchan, como estaba al empezar. */
export interface Fighter {
  /** Margen desde la experiencia inicial hasta el tope que esté vigente en esta entrega. */
  expRoom?: () => number | undefined;
  unavailable?: boolean;
  item: number;
  evs: StatSet;
  level: number;
  /** De otro entrenador, y quizá de otro idioma: gana más. */
  traded: 'no' | 'same-language' | 'other-language';
}
/** Lo ganado hasta ahora: los puntos que se suman y los de esfuerzo, ya sumados, en el orden del juego. */
export interface Gain {
  exp: number;
  evs: number[];
}

const ITEM = { expShare: 216, machoBrace: 215, amuletCoin: 223, luckyEgg: 231, luckIncense: 319 };
/** Cada uno suma 4 a una estadística por rival (Pesa, Brazal, Cinto, Franja, Banda y Lente Recia). */
const POWER_ITEMS: Record<number, keyof StatSet> = { 289: 'atk', 290: 'def', 291: 'spa', 292: 'spd', 293: 'spe', 294: 'hp' };
const POWER = 4;
const EV_ORDER: readonly (keyof StatSet)[] = ['hp', 'atk', 'def', 'spe', 'spa', 'spd'];
const MAX_EVS = 510;
const MAX_EV = 255;
const MAX_LEVEL = 100;

/**
 * Las órdenes que dicen quién está en el campo, y dónde van en ellas el Pokémon del campo y el hueco de su equipo. Un salvaje
 * no sale de una Ball: tiene la suya, sin hueco (es el único de su equipo).
 */
export const ORDER = { wild: 2, showAtStart: 3, show: 4, faint: 26 } as const;
const AT = { to: 0, battler: 1, order: 4, slot: 16 } as const;
const TO_CLIENT = 1;

/** La orden que da el retado en ese paquete, o null si no es una: a qué Pokémon del campo y, si es que salga, su hueco. */
export function orderOf({ from, type, data }: GamePacket): { battler: number; order: number; slot?: number } | null {
  if (from !== 0 || type !== PACKET.action || data[AT.to] !== TO_CLIENT) return null;
  const [battler, order] = [data[AT.battler], data[AT.order]];
  const shows = (order === ORDER.showAtStart || order === ORDER.show) && data.length >= AT.slot + 4;
  return { battler, order, ...(shows ? { slot: data[AT.slot] } : {}) };
}

export class Gains {
  /** Hueco del equipo por puesto propio en el campo. */
  private readonly active = new Map<number, number>();
  private readonly fainted = new Set<number>();
  /** Los que han estado en el campo alguna vez: para la Moneda Amuleto. */
  private readonly sent = new Set<number>();
  /** Cada rival del campo: su hueco, si es salvaje y quiénes de los míos se han enfrentado a él. */
  private readonly foes = new Map<number, { slot: number; wild: boolean; faced: Set<number> }>();
  private readonly gained: Gain[];

  constructor(
    side: number,
    private readonly team: readonly Fighter[],
    /** Quién es el rival que está en ese sitio del campo y ese hueco de su equipo. */
    private readonly foe: (battler: number, slot: number) => Foe | null,
    private readonly yieldOf: (species: number) => Yield | null,
    /** Los del equipo que se quedan fuera del combate, si pueden ganar algo: van detrás de los que luchan. */
    rest: readonly Fighter[] = [],
    /** Qué parte ganan los que no se enfrentan a un rival, en este momento (ADR 0044). */
    private readonly percent: () => number = () => 0,
    contest = false,
  ) {
    this.mine = contest ? [side, side + 2] : [side * 2];
    this.rivals = contest ? [1 - side, 3 - side] : [1, 3];
    this.everyone = [...team, ...rest];
    this.gained = this.everyone.map((f) => ({ exp: 0, evs: EV_ORDER.map((stat) => f.evs[stat]) }));
  }
  private readonly mine: number[];
  private readonly rivals: number[];
  private readonly everyone: readonly Fighter[];

  list = (): readonly Gain[] => this.gained;
  /** Alguno de los que han salido lleva la Moneda Amuleto o el Incienso Duplo: el premio es el doble. */
  doublesPrize = (): boolean => [...this.sent].some((slot) => [ITEM.amuletCoin, ITEM.luckIncense].includes(this.team[slot]?.item));

  see(packet: GamePacket): void {
    const seen = orderOf(packet);
    if (!seen) return;
    const { battler, order, slot } = seen;
    if (order === ORDER.wild) this.shown(battler, 0, true);
    else if (slot !== undefined) this.shown(battler, slot);
    else if (order === ORDER.faint) this.faints(battler);
  }

  private shown(battler: number, slot: number, wild = false): void {
    if (this.mine.includes(battler)) {
      this.active.set(battler, slot);
      this.sent.add(slot);
      for (const foe of this.foes.values()) foe.faced.add(slot);
    } else if (this.rivals.includes(battler)) this.foes.set(battler, { slot, wild, faced: new Set(this.active.values()) });
  }

  private faints(battler: number): void {
    const own = this.active.get(battler);
    if (own !== undefined) {
      this.fainted.add(own);
      this.active.delete(battler);
    }
    const fallen = this.foes.get(battler);
    if (!fallen) return;
    this.foes.delete(battler);
    const foe = this.foe(battler, fallen.slot);
    const gives = foe && this.yieldOf(foe.species);
    if (foe && gives) this.share(fallen.faced, Math.floor((gives.exp * foe.level) / 7), gives, fallen.wild);
  }

  private share(faced: ReadonlySet<number>, total: number, gives: Yield, wild: boolean): void {
    const percent = this.percent();
    const alive = this.everyone.map((_, i) => i).filter((i) => !this.everyone[i].unavailable && !this.fainted.has(i));
    const fought = alive.filter((i) => faced.has(i));
    // Si ya cobra todo el equipo, el objeto no cuenta: quitaría la mitad a los que luchan.
    const holders = percent > 0 ? [] : alive.filter((i) => this.team[i]?.item === ITEM.expShare);
    const half = holders.length > 0 ? Math.floor(total / 2) : total;
    const each = fought.length > 0 ? Math.max(1, Math.floor(half / fought.length)) : 0;
    const shared = holders.length > 0 ? Math.max(1, Math.floor(half / holders.length)) : 0;
    // Si los que lucharon han caído a la vez que el rival, el juego no reparte el total entre nadie: la parte es de todo él.
    const bench = faced.size > 0 ? benchExp(fought.length > 0 ? each : total, percent) : 0;
    for (const i of alive) {
      const fighter = this.everyone[i];
      let exp = (fought.includes(i) ? each : bench) + (holders.includes(i) ? shared : 0);
      if (exp === 0 || fighter.level >= MAX_LEVEL) continue;
      const boost = (percent: number) => (exp = Math.floor((exp * percent) / 100));
      if (fighter.item === ITEM.luckyEgg) boost(150);
      if (!wild) boost(150); // es de un entrenador
      if (fighter.traded !== 'no') boost(fighter.traded === 'other-language' ? 170 : 150);
      const remaining = (fighter.expRoom?.() ?? Infinity) - this.gained[i].exp;
      if (remaining <= 0) continue;
      this.gained[i].exp += Math.min(exp, remaining);
      this.train(this.gained[i].evs, fighter.item, gives);
    }
  }

  private train(evs: number[], item: number, gives: Yield): void {
    EV_ORDER.forEach((stat, i) => {
      const total = evs.reduce((a, b) => a + b, 0);
      let more = gives.evs[stat] + (POWER_ITEMS[item] === stat ? POWER : 0);
      if (item === ITEM.machoBrace) more *= 2;
      evs[i] += Math.max(0, Math.min(more, MAX_EVS - total, MAX_EV - evs[i]));
    });
  }
}

/** Lo que da cada especie, de su ficha en la ROM (`a/0/0/2`). */
export function parseYield(personal: Uint8Array): Yield | null {
  if (personal.length < 12) return null;
  const bits = personal[10] | (personal[11] << 8);
  const evs = Object.fromEntries(EV_ORDER.map((stat, i) => [stat, (bits >> (i * 2)) & 3])) as unknown as StatSet;
  return { exp: personal[9], evs };
}
