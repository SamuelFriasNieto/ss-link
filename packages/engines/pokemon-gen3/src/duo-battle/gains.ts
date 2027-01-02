// La experiencia de un combate en pareja (ADR 0038). El juego del retado no la reparte: apunta quién ha caído y contra quiénes, y cada
// juego hace aquí la cuenta de los suyos con las reglas del juego, el reparto (ADR 0044) y el tope (ADR 0056) de cada jugador.
import { benchExp } from '@ss-link/family-pokemon';
import { GAINS } from './program';

/** Un rival que ha caído. */
export interface Fallen {
  /** Con el número del juego, no el nacional. */
  species: number;
  level: number;
  /** Un bit por cada hueco del combate: los que se han enfrentado a él, y los que seguían en pie. */
  sent: number;
  alive: number;
  /** No queda ninguno más. */
  last: boolean;
  /** Qué combatiente era. */
  battler: number;
}
export const readFallen = (data: Uint8Array): Fallen => ({
  species: data[GAINS.species] | (data[GAINS.species + 1] << 8),
  level: data[GAINS.level],
  sent: data[GAINS.sent],
  alive: data[GAINS.alive],
  last: data[GAINS.last] === 1,
  battler: data[GAINS.battler],
});

/** Lo que da una especie: la experiencia y el esfuerzo de cada estadística, en el orden del juego. */
export interface Yield {
  exp: number;
  evs: readonly number[];
}
export interface Fighter {
  /** Su hueco en el combate, o null si no lucha. */
  slot: number | null;
  /** Puede ganar algo: ni es un huevo ni estaba debilitado al empezar. */
  able: boolean;
  level: number;
  item: number;
  /** De otro entrenador: gana más. */
  traded: boolean;
  /** Lo que le falta para el tope, contando solo lo que tenía. */
  room: number;
  evs: readonly number[];
}
export interface Gain {
  exp: number;
  /** Los puntos de esfuerzo, ya sumados. */
  evs: number[];
}

const ITEM = { machoBrace: 181, expShare: 182, luckyEgg: 197 };
const [MAX_EV, MAX_EVS, MAX_LEVEL] = [255, 510, 100];
const half = (n: number) => Math.floor((n * 150) / 100);

/** `trainer`: son de un entrenador, y dan la mitad más. */
export function gainsOf(
  fallen: readonly Fallen[],
  team: readonly Fighter[],
  yieldOf: (species: number) => Yield | null,
  { percent, trainer }: { percent: number; trainer: boolean },
): Gain[] {
  const gains = team.map(({ evs }) => ({ exp: 0, evs: [...evs] }));
  for (const { species, level, sent, alive } of fallen) {
    const gives = yieldOf(species);
    if (!gives) continue;
    const total = Math.floor((gives.exp * level) / 7);
    const up = team.map(({ slot, able }) => able && (slot === null || (alive & (1 << slot)) !== 0));
    // Los de la pareja también cuentan al partir.
    const fighters = [0, 1, 2, 3, 4, 5].filter((slot) => sent & alive & (1 << slot)).length;
    const fought = ({ slot }: Fighter) => slot !== null && (sent & alive & (1 << slot)) !== 0;
    // Si ya cobra todo el equipo, el objeto no cuenta: quitaría la mitad a los que luchan.
    const holders = percent > 0 ? 0 : team.filter(({ item }, i) => up[i] && item === ITEM.expShare).length;
    const split = holders ? Math.floor(total / 2) : total;
    const each = fighters ? Math.max(1, Math.floor(split / fighters)) : 0;
    const shared = holders ? Math.max(1, Math.floor(split / holders)) : 0;
    const bench = benchExp(fighters ? each : total, percent);
    team.forEach((mon, i) => {
      let exp = (fought(mon) ? each : bench) + (holders && mon.item === ITEM.expShare ? shared : 0);
      const left = mon.room - gains[i].exp;
      if (!up[i] || !exp || mon.level >= MAX_LEVEL || left <= 0) return;
      if (mon.item === ITEM.luckyEgg) exp = half(exp);
      if (trainer) exp = half(exp);
      if (mon.traded) exp = half(exp);
      gains[i].exp += Math.min(exp, left);
      const { evs } = gains[i];
      gives.evs.forEach((more, stat) => {
        const sum = evs.reduce((a, b) => a + b, 0);
        evs[stat] += Math.max(0, Math.min(more * (mon.item === ITEM.machoBrace ? 2 : 1), MAX_EV - evs[stat], MAX_EVS - sum));
      });
    });
  }
  return gains;
}
