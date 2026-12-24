// Lo que pasa en cada capítulo, al ritmo de su clip: los tiempos son segundos del vídeo, para que casen con lo que se ve.
import type { EmoteId } from './overlay';
import type { Chapter, Side } from './scenes';

/** Un punto de la pantalla de una de las dos partidas, en píxeles de la consola. */
export interface Spot {
  side: Side;
  at: readonly [x: number, y: number];
}
export type Color = 'gold' | 'silver';

/** Lo que un momento puede hacer en la página. */
export interface Stage {
  /** Algo cruza de una partida a la otra. */
  spark(from: Spot, to: Spot, color: Color): void;
  burst(at: Spot, color: Color): void;
  bubble(side: Side, emote: EmoteId): void;
  flash(side: Side): void;
}
export type Cue = (stage: Stage) => void;

/** Dónde está cada uno (la segunda clave) en la pantalla de cada partida (la primera). */
export const PLAYERS: Record<Side, Record<Side, readonly [number, number]>> = {
  leo: { leo: [129, 79.5], ana: [144, 104.8] },
  ana: { leo: [111, 55.8], ana: [129, 79.5] },
};
/** `who`, tal como se le ve en la partida de `side`. */
export const seenIn = (side: Side, who: Side): Spot => ({ side, at: PLAYERS[side][who] });

/** La medalla: donde la recibe Ana y donde le sale a Leo. */
const WON: Spot = { side: 'ana', at: [128, 116] };
const SHARED: Spot = { side: 'leo', at: [97, 92] };

export const CUES: Record<Chapter, readonly (readonly [at: number, cue: Cue])[]> = {
  map: [
    [2.4, (s) => (s.spark(seenIn('leo', 'leo'), seenIn('ana', 'leo'), 'gold'), s.spark(seenIn('ana', 'ana'), seenIn('leo', 'ana'), 'silver'))],
    [2.9, (s) => (s.burst(seenIn('ana', 'leo'), 'gold'), s.burst(seenIn('leo', 'ana'), 'silver'))],
    [3.6, (s) => s.bubble('ana', 'smile')],
    [4.4, (s) => s.bubble('leo', 'heart')],
  ],
  challenge: [[3, (s) => s.spark(seenIn('leo', 'leo'), seenIn('ana', 'ana'), 'gold')]],
  battle: [],
  medal: [
    [1.5, (s) => s.spark(WON, SHARED, 'gold')],
    [2.05, (s) => (s.flash('leo'), s.burst(SHARED, 'gold'))],
  ],
};

/** En el primer capítulo, desde cuándo se ven los dos: antes, cada uno está solo en su partida. */
export const TOGETHER = 2.95;
/** Desde dónde sigue el clip del reto cuando alguien acepta. */
export const ACCEPTED = 7.8;

/** El aviso del combate en pareja. Si nadie lo toca, «Unirme» se pulsa solo. */
export function dialogAt(time: number): 'hidden' | 'shown' | 'pressed' {
  if (time <= 3.5 || time >= 7.6) return 'hidden';
  return time > 7.35 ? 'pressed' : 'shown';
}

/** ¿Se ve la notificación de la medalla? */
export const noticeAt = (time: number): boolean => time > 2.35 && time < 5.8;

/** Reparte los momentos de un capítulo según avanza su clip: cada uno, una vez por vuelta. */
export class Cues {
  private last = 0;
  private readonly done = new Set<Cue>();

  constructor(private readonly cues: readonly (readonly [at: number, cue: Cue])[]) {}

  /** Los que tocan al llegar al segundo `now`. `looped`: el clip ha vuelto a empezar. */
  advance(now: number): { looped: boolean; due: Cue[] } {
    const looped = now < this.last - 0.3;
    if (looped) this.done.clear();
    this.last = now;
    const due = this.cues.filter(([at, cue]) => now >= at && now < at + 0.8 && !this.done.has(cue)).map(([, cue]) => cue);
    for (const cue of due) this.done.add(cue);
    return { looped, due };
  }
}
