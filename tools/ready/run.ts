// Corre las comprobaciones a la vez y, si pasan, las pruebas con el juego a la vez, y lo resume en pocas líneas: quien lo lee
// es un agente, y cada línea de más le cuesta. No se mezclan: con el procesador lleno, los tests pasan de su tiempo máximo, y el
// motor da por perdido un combate si el juego tarda en contestar (`SILENCE_MS`).
import type { CaseResult } from '../duo-battle/batch';

export interface Job {
  id: string;
  run(): Promise<CaseResult>;
}

export interface RunDeps {
  checks: readonly Job[];
  games: readonly Job[];
  /** Las que tocaban, pero no se pueden correr en este equipo. */
  missing?: readonly string[];
  slot(): Promise<() => void>;
  say(text: string): void;
}

/** Con esto en rojo los juegos se prueban igual: arreglarlo no cambia lo que hacen. */
const HARMLESS = new Set(['format:check', 'lint']);
const MOST_LINES = 60;
const LAST_LINES = 30;

/** De la salida de una prueba, lo que dice qué ha fallado. El emulador escribe por su cuenta, también en medio de una línea. */
export function complaints(output: string): string {
  const lines = output.split(/\r?\n/);
  const found: string[] = [];
  let trace = false;
  for (const line of lines) {
    const at = line.search(/FALLO |MAL {2}|\w*Error: |× |FAIL /);
    trace = at >= 0 || (trace && /^\s+at /.test(line));
    if (trace) found.push(at > 0 ? line.slice(at) : line);
  }
  if (found.length) return found.slice(0, MOST_LINES).join('\n');
  return lines
    .filter((l) => l.trim())
    .slice(-LAST_LINES)
    .join('\n');
}

/** El entorno, sin las opciones con las que se ha llamado a pnpm: con `-s`, las comprobaciones no dirían qué ha fallado. */
export const ownEnv = (env: NodeJS.ProcessEnv): NodeJS.ProcessEnv => Object.fromEntries(Object.entries(env).filter(([name]) => !/^p?npm_config_/i.test(name)));

/** Lo corre todo y lo cuenta. Devuelve si no ha fallado nada. */
export async function runAll({ checks, games, missing = [], slot, say }: RunDeps): Promise<boolean> {
  const results = new Map<string, CaseResult>();
  const failed = (jobs: readonly Job[]) => jobs.filter(({ id }) => results.get(id)?.state === 'mal').map(({ id }) => id);
  const together = async (jobs: readonly Job[]) => {
    const going: Promise<void>[] = [];
    for (const { id, run } of jobs) {
      const release = await slot(); // de uno en uno, para que empiecen en este orden
      going.push(
        run()
          .then((result) => {
            results.set(id, result);
            if (result.state === 'mal') say(`\n== ${id}: MAL\n${complaints(result.output)}`);
          })
          .finally(release),
      );
    }
    await Promise.all(going);
  };
  await together(checks);
  const changing = failed(checks).some((id) => !HARMLESS.has(id));
  if (!changing) await together(games);

  say('\n== Resumen');
  for (const { id } of [...checks, ...games]) {
    const got = results.get(id);
    say(`${(!got ? 'sin probar' : got.state === 'mal' ? 'MAL' : got.state).padEnd(14)} ${id}${got ? ` (${Math.round(got.seconds)} s)` : ''}`);
  }
  const lost = failed(games);
  if (changing && games.length) say('\nLos juegos no se han probado: el código va a cambiar. Arréglalo y repite.');
  if (lost.length) say(`\nMientras lo arreglas, repite solo eso: pnpm ready --only ${lost.join(',')}`);
  const ok = !failed(checks).length && !lost.length;
  if (ok) say(missing.length ? `\nBien lo que se ha probado, pero falta ${missing.join(', ')}` : '\nTodo bien');
  return ok;
}
