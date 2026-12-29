// Estadísticas de uso (ADR 0079, docs/estadisticas.md): al iniciar un juego, un aviso anónimo a PostHog. Lo que envía
// se le cuenta al jugador en Ajustes → Diagnóstico y en el README: si cambia aquí, cambia allí.
import { randomUUID } from 'node:crypto';

export interface UsageDeps {
  /** La clave del proyecto de PostHog, que solo lleva la versión publicada; null: no se envía nada. */
  key: string | null;
  version: string;
  send(url: string, init: RequestInit): Promise<Response>;
  /** El último día que se envió algo, como lo dejó `remember`. */
  lastDay(): unknown;
  remember(day: string): void;
}

export class Usage {
  /** El día del aviso que está en camino como primero: el siguiente ya no lo es, aunque aún no haya respuesta. */
  private claimed: string | null = null;

  constructor(private readonly deps: UsageDeps) {}

  /** `game`: el id del juego, o null si no se reconoce. Nunca falla: jugar no depende de esto. */
  async started(game: string | null, now = Date.now()): Promise<void> {
    const { key, version, send, lastDay, remember } = this.deps;
    if (key === null) return;
    const day = new Date(now).toISOString().slice(0, 10); // en UTC, como los días de PostHog
    const first = lastDay() !== day && this.claimed !== day;
    if (first) this.claimed = day;
    try {
      const res = await send('https://eu.i.posthog.com/i/v0/e/', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: AbortSignal.timeout(10_000),
        body: JSON.stringify({
          api_key: key,
          event: 'game_started',
          distinct_id: randomUUID(), // uno por envío: PostHog lo exige, pero no sirve para seguir a nadie
          properties: { game: game ?? 'unknown', app_version: version, first_today: first, $process_person_profile: false, $geoip_disable: true },
        }),
      });
      if (!res.ok) throw new Error(`respuesta ${res.status}`);
      if (first) remember(day);
    } catch (err) {
      if (first) this.claimed = null;
      console.warn('No se pudo enviar el aviso de uso:', (err as Error).message);
    }
  }
}
