// Los errores y las situaciones raras que casi nadie cuenta, a PostHog y sin identificar a nadie (ADR 0079,
// docs/estadisticas.md). Lo que envía se le cuenta al jugador en Ajustes → Diagnóstico y en el README: si cambia aquí, cambia allí.
import { createHash } from 'node:crypto';
import type { Failure, Problem } from '../failure';
import { capture, type PosthogDeps } from './posthog';
import { scrub } from './scrub';
import { frames } from './stack';

/** Dónde ha pasado. `gpu` es de Chromium. */
export type AppProcess = 'main' | 'engine' | 'window' | 'gpu';

export interface ReportsDeps extends PosthogDeps {
  /** El nombre de usuario de Windows, para quitarlo de los mensajes. */
  user: string;
  /** El mapa de uno de los archivos compilados, o null si no está. */
  readMap(name: string): string | null;
}

/** Errores distintos que se envían cada vez que se abre la app. */
export const MAX_FAILURES = 20;

/** Lo escribe Electron cuando falla algo que ha pedido la ventana. */
const HANDLER = /^Error occurred in handler for/;

export class Reports {
  /** El juego abierto, o el último que lo estuvo. */
  game: string | null = null;
  private readonly failures = new Set<string>();
  private readonly problems = new Set<string>();

  constructor(private readonly deps: ReportsDeps) {}

  /** Cada error se envía una vez por cada vez que se abre la app: uno por fotograma gastaría el cupo del mes en minutos. */
  failure(process: AppProcess, f: Failure): void {
    if (this.deps.key === null || this.failures.size >= MAX_FAILURES) return;
    // Un `Error` corriente es lo que se le explica al jugador («elige antes un juego»): ya lo lee en la ventana.
    if (HANDLER.test(f.context) && f.type === 'Error') return;
    const context = scrub(f.context, this.deps.user);
    const message = scrub(f.message, this.deps.user);
    const trace = frames(f.stack, this.deps.readMap).map((s) => ({ ...s, function: scrub(s.function, this.deps.user) }));
    const top = trace.find((s) => s.in_app);
    // Los agrupamos nosotros. Sin la línea, que cambia con cada versión; y si no hay más, por el mensaje, sin sus números.
    const where = top ? `${top.filename} ${top.function}` : context || message.replace(/\d+/g, '#');
    const id = createHash('sha256').update([process, f.type, context, where].join('\n')).digest('hex');
    if (this.failures.has(id)) return;
    this.failures.add(id);
    this.send(
      '$exception',
      {
        $exception_list: [
          {
            type: scrub(f.type, this.deps.user),
            value: [context, message].filter(Boolean).join(' '),
            mechanism: { handled: true, synthetic: false },
            ...(trace.length > 0 && { stacktrace: { type: 'raw', frames: trace } }),
          },
        ],
        $exception_fingerprint: id,
        process,
      },
      this.game,
    );
  }

  /** `game`: null si no tiene que ver con el juego abierto. */
  problem(problem: Problem, details: Record<string, string> = {}, game = this.game): void {
    if (this.deps.key === null) return;
    const id = JSON.stringify([problem, details, game]);
    if (this.problems.has(id)) return;
    this.problems.add(id);
    this.send('game_problem', { problem, ...details }, game);
  }

  /** Nunca falla. Y avisa con `warn`: `console.error` volvería aquí. */
  private send(event: string, properties: Record<string, unknown>, game: string | null): void {
    capture(this.deps, event, { ...properties, game: game ?? 'none' }).catch((err) =>
      console.warn('No se pudo enviar un aviso de error:', (err as Error).message),
    );
  }
}
