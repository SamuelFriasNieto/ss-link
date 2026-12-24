// Qué Pokémon de cada bando rival han salido ya al campo en este combate (#114). El motor solo dice quién está ahora;
// aquí se recuerda quién ha estado, para que un Pokémon desvelado no vuelva a taparse al retirarse o debilitarse.
import type { BattleSide, PartyMon } from '@ss-link/family-pokemon';

/** Lecturas seguidas sin combate que hacen falta para darlo por acabado: una suelta puede ser una lectura a medias. */
const LOST_READS = 3;

/** Los desvelados, en sus huecos nuevos: el primero de los iguales a cada uno. */
function follow({ mons, seen }: { mons: string[]; seen: Set<number> }, now: string[]): Set<number> {
  const left = now.map((key): string | null => key);
  const moved = new Set<number>();
  for (const slot of seen) {
    const at = left.indexOf(mons[slot]);
    if (at < 0) continue;
    moved.add(at);
    left[at] = null;
  }
  return moved;
}

/** Quién es: los iguales de un entrenador comparten PID, y no se distinguen. */
const who = (m: PartyMon) => `${m.pid}:${m.species}:${m.level}`;

export class Seen {
  private battle = '';
  /** De cada bando, quién hay en cada hueco y los huecos desvelados. */
  private sides: { mons: string[]; seen: Set<number> }[] = [];
  private lost = 0;

  /** Lo desvelado de cada bando, tras ver este combate. En un salvaje, todo: no hay nada que tapar. */
  see(kind: 'wild' | 'trainer', foes: readonly BattleSide[]): number[][] {
    this.lost = 0;
    // Un combate es el mismo mientras lo sean sus rivales, aunque cambien de sitio: contra una pareja, un entrenador solo
    // pasa a los suyos de un lado a otro (#317).
    const teams = foes.map((side) => side.mons.map(who));
    const battle = teams.map((mons) => [...mons].sort().join()).join('|');
    if (battle !== this.battle) {
      this.battle = battle;
      this.sides = teams.map((mons) => ({ mons, seen: new Set() }));
    }
    return foes.map((side, i) => {
      const known = this.sides[i];
      if (known.mons.join() !== teams[i].join()) known.seen = follow(known, teams[i]);
      known.mons = teams[i];
      (kind === 'wild' ? side.mons.map((_, slot) => slot) : side.active).forEach((slot) => known.seen.add(slot));
      return [...known.seen].sort((a, b) => a - b);
    });
  }

  /** No hay combate: tras unas lecturas seguidas así, se olvida lo desvelado. */
  none(): void {
    if (++this.lost >= LOST_READS) {
      this.battle = '';
      this.sides = [];
    }
  }
}
