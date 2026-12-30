// Cuándo un combate ha dejado de avanzar, para no seguir pulsando hasta agotar los intentos.

/** El combate no va a acabar: lo que quedaba del caso dependía de eso, y se deja ahí. */
export class Stopped extends Error {}

/** Cuántos paquetes nuevos del juego lleva mandados el panel, contando este mensaje. Lo repetido y las confirmaciones no suman. */
export function packetsSent(before: number, channel: string, msg: unknown): number {
  const { t, n, p } = msg as { t?: unknown; n?: unknown; p?: unknown };
  if (channel !== 'friend-panel.battle' || t !== 'data' || typeof n !== 'number' || !Array.isArray(p)) return before;
  return Math.max(before, n + p.length);
}

type Side = { active: number[]; mons: { species: number; hp: number; maxHp: number }[] };
type Seen = { packets: number; phase: string; battle: unknown } | null;

/**
 * Lo que cambia mientras un combate avanza: lo que manda cada uno, su fase y lo que `BATTLE` ve en el campo. Los paquetes solos
 * no valen: cuando uno se va, el otro sigue peleando y ya no manda nada. `null`: quien se ha ido.
 */
export const news = (players: readonly Seen[]): string => JSON.stringify(players);

/** Lo mismo en una línea, para quien mire por qué se ha parado. */
export function sight(seen: Seen): string {
  if (!seen) return 'se ha ido';
  const { player, foes = [] } = (seen.battle ?? {}) as { player?: Side; foes?: Side[] };
  const field = (sides: Side[]) =>
    sides.map(({ active, mons }) => active.map((slot) => `${mons[slot]?.species} (${mons[slot]?.hp}/${mons[slot]?.maxHp})`).join(' y ') || 'nadie').join(' y ');
  const sides = [...(player ? [`el suyo: ${field([player])}`] : []), ...(foes.length ? [`enfrente: ${field(foes)}`] : [])];
  return `${seen.phase}, ${seen.packets} paquetes; ${sides.join('; ') || 'BATTLE no ve ningún combate'}`;
}

export class Stall {
  private last: { progress: string; at: number } | null = null;
  /** `limit`: los fotogramas sin nada nuevo que se dan por normales (textos, animaciones, evoluciones). */
  stuck(progress: string, time: number, limit: number): boolean {
    if (this.last?.progress !== progress) this.last = { progress, at: time };
    return time - this.last.at > limit;
  }
}
