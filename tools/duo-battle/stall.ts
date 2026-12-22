// Cuándo un combate por la sala ha dejado de avanzar, para no seguir pulsando hasta agotar los intentos.

/** Cuántos paquetes nuevos del juego lleva mandados el panel, contando este mensaje. Lo repetido y las confirmaciones no suman. */
export function packetsSent(before: number, channel: string, msg: unknown): number {
  const { t, n, p } = msg as { t?: unknown; n?: unknown; p?: unknown };
  if (channel !== 'friend-panel.battle' || t !== 'data' || typeof n !== 'number' || !Array.isArray(p)) return before;
  return Math.max(before, n + p.length);
}

export class Stall {
  private last: { progress: number; at: number } | null = null;
  /** `limit`: los fotogramas sin nada nuevo que se dan por normales (textos, animaciones, evoluciones). */
  constructor(private readonly limit: number) {}

  stuck(progress: number, time: number): boolean {
    if (this.last?.progress !== progress) this.last = { progress, at: time };
    return time - this.last.at > this.limit;
  }
}
