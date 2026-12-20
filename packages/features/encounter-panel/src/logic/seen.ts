// Qué Pokémon de cada bando rival han salido ya al campo en este combate (#114). El motor solo dice quién está ahora;
// aquí se recuerda quién ha estado, para que un Pokémon desvelado no vuelva a taparse al retirarse o debilitarse.
import type { BattleSide } from '@ss-link/family-pokemon';

/** Lecturas seguidas sin combate que hacen falta para darlo por acabado: una suelta puede ser una lectura a medias. */
const LOST_READS = 3;

export class Seen {
  private battle = '';
  private seen: Set<number>[] = [];
  private lost = 0;

  /** Lo desvelado de cada bando, tras ver este combate. En un salvaje, todo: no hay nada que tapar. */
  see(kind: 'wild' | 'trainer', foes: readonly BattleSide[]): number[][] {
    this.lost = 0;
    // Un combate es el mismo mientras lo sean sus rivales.
    const battle = foes.map((s) => s.mons.map((m) => `${m.pid}:${m.species}`).join(',')).join('|');
    if (battle !== this.battle) {
      this.battle = battle;
      this.seen = foes.map(() => new Set());
    }
    return foes.map((side, i) => {
      const seen = this.seen[i];
      (kind === 'wild' ? side.mons.map((_, slot) => slot) : side.active).forEach((slot) => seen.add(slot));
      return [...seen].sort((a, b) => a - b);
    });
  }

  /** No hay combate: tras unas lecturas seguidas así, se olvida lo desvelado. */
  none(): void {
    if (++this.lost >= LOST_READS) {
      this.battle = '';
      this.seen = [];
    }
  }
}
