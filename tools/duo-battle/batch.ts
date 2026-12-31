// Una tanda de casos: cada uno en su proceso y varios a la vez. El límite es de todo el PC, no de cada tanda: con varios
// agentes probando, si cada uno llenara el procesador, todos irían más lentos.
import { fork } from 'node:child_process';
import { createServer } from 'node:net';
import { cpus } from 'node:os';

export interface CaseResult {
  state: 'bien' | 'mal' | 'no disponible';
  output: string;
  seconds: number;
}

/** Con esto en el entorno, el proceso es un caso de una tanda: el hueco ya lo tiene quien lo ha lanzado. */
export const IN_BATCH = 'SS_LINK_DUO_CASO';
/** Con qué empieza la línea que dice lo que ese juego no tiene. */
export const NOT_AVAILABLE = 'No disponible en este juego:';

/** Un caso son dos juegos y quien los coordina. */
const PER_CASE = 3;
const FIRST_PORT = 47731;
/** Cuántos casos caben a la vez en este equipo. */
export const SLOTS = Math.max(1, Math.floor(cpus().length / PER_CASE));
const SLOT_PORTS = Array.from({ length: SLOTS }, (_, i) => FIRST_PORT + i);
const RETRY_MS = 500;

/** Lo que tardan, más o menos, frente a un combate suelto. */
const weight = (name: string) => (name.startsWith('sala-liga-campeon') ? 4 : name.startsWith('sala-liga') ? 3 : name.startsWith('sala') ? 2 : 1);
export const longestFirst = (cases: readonly string[]) => [...cases].sort((a, b) => weight(b) - weight(a));

/** Ocupa el puerto y devuelve cómo soltarlo, o null si lo tiene otro. */
function hold(port: number): Promise<(() => void) | null> {
  return new Promise((done, fail) => {
    const server = createServer((socket) => socket.destroy());
    server.once('error', (err: NodeJS.ErrnoException) => (err.code === 'EADDRINUSE' ? done(null) : fail(err)));
    server.listen({ port, host: '127.0.0.1', exclusive: true }, () => {
      server.unref();
      done(() => void server.close());
    });
  });
}

/**
 * Espera un hueco y devuelve cómo soltarlo. Cada hueco es un puerto local ocupado, y no un archivo, porque Windows lo suelta
 * solo cuando el proceso acaba, también si lo matan. `onWait`: una vez, si hay que esperar.
 */
export async function takeSlot(ports: readonly number[] = SLOT_PORTS, onWait: () => void = () => {}): Promise<() => void> {
  for (let tries = 0; ; tries++) {
    let taken = 0;
    for (const port of ports)
      try {
        const release = await hold(port);
        if (release) return release;
        taken++;
      } catch {
        // Ese puerto no se puede usar en este equipo: no cuenta.
      }
    if (taken === 0) return () => {}; // aquí no hay red, ni local: se prueba sin límite
    if (tries === 0) onWait();
    await new Promise((r) => setTimeout(r, RETRY_MS));
  }
}

export interface BatchDeps {
  /** `own`: cuántos casos de esta tanda están en marcha. Con alguno, esperar no quiere decir que haya otra sesión. */
  slot(own: number): Promise<() => void>;
  run(name: string): Promise<CaseResult>;
  say(text: string): void;
}

/** Corre los casos y lo cuenta. Devuelve si no ha fallado ninguno. */
export async function runBatch(cases: readonly string[], { slot, run, say }: BatchDeps): Promise<boolean> {
  const results = new Map<string, CaseResult>();
  const started: Promise<void>[] = [];
  let running = 0;
  for (const name of longestFirst(cases)) {
    const release = await slot(running); // de uno en uno, para que empiecen en este orden
    running++;
    say(`Empieza ${name}`);
    started.push(
      run(name)
        .then((result) => {
          results.set(name, result);
          say(result.output.trimEnd());
        })
        .finally(() => {
          running--;
          release();
        }),
    );
  }
  await Promise.all(started);
  say('\n== Resumen');
  for (const name of cases) {
    const { state, seconds } = results.get(name)!;
    say(`${(state === 'mal' ? 'MAL' : state).padEnd(14)} ${name} (${Math.round(seconds)} s)`);
  }
  const failed = cases.filter((name) => results.get(name)!.state === 'mal');
  say(failed.length ? `\n${failed.length} de ${cases.length} casos han fallado. Para repetir solo esos: --casos ${failed.join(',')}` : '\nTodo bien');
  return failed.length === 0;
}

/** Un caso en su proceso, con las mismas opciones que este. `mostSeconds`: lo que puede tardar antes de darlo por colgado. */
export function forkCase(cli: string, args: readonly string[], mostSeconds?: number): Promise<CaseResult> {
  const start = Date.now();
  return new Promise((done) => {
    const child = fork(cli, args, { execArgv: process.execArgv, env: { ...process.env, [IN_BATCH]: '1' }, stdio: ['ignore', 'pipe', 'pipe', 'ipc'] });
    const parts: Buffer[] = [];
    for (const stream of [child.stdout, child.stderr]) stream?.on('data', (d: Buffer) => parts.push(d));
    const late =
      mostSeconds === undefined
        ? undefined
        : setTimeout(() => {
            parts.push(Buffer.from(`\nError: no ha acabado en ${mostSeconds} s\n`));
            child.kill();
          }, mostSeconds * 1000);
    child.once('error', (err) => parts.push(Buffer.from(String(err))));
    child.once('close', (code) => {
      clearTimeout(late);
      const output = Buffer.concat(parts).toString('utf8');
      const state = code !== 0 ? 'mal' : output.split('\n').some((line) => line.startsWith(NOT_AVAILABLE)) ? 'no disponible' : 'bien';
      done({ state, output, seconds: (Date.now() - start) / 1000 });
    });
  });
}
