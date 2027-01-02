// Lo que ve el coordinador de cada uno de los dos juegos de xy.ts y de gba.ts, y la cuenta de lo que no está bien.
import type { DuoOutcome } from '@ss-link/family-pokemon';
import { type ChildProcess, fork } from 'node:child_process';
import { join } from 'node:path';
import type { Order, State, WirePacket } from './xy-game';

let failures = 0;
export const failed = () => failures;
export const check = (ok: boolean, what: string) => {
  if (!ok) failures++;
  console.log(`${ok ? 'bien' : 'MAL '} ${what}`);
};

/** Quién es: en la 3DS, `id`; en Esmeralda (gba.ts), su PID. */
type Known = { id?: unknown; pid?: number };
const who = ({ id, pid }: Known) => id ?? pid;
/** Los de antes, cada uno en su sitio. Detrás puede haber uno recién capturado. */
export const sameTeam = (was: { team: readonly Known[] }, now: { team: readonly Known[] }): boolean =>
  was.team.every((mon, i) => now.team[i] !== undefined && who(now.team[i]) === who(mon)) && new Set(now.team.map(who)).size === now.team.length;

/** `O` y `S`: las órdenes que entiende el juego y lo que cuenta de su partida. `script`: el que lo lleva, en su proceso. */
export class Game<O = Order, S = State> {
  private readonly child: ChildProcess;
  private next = 0;
  private readonly wait = new Map<number, { ok(v: never): void; no(e: Error): void }>();
  readonly ready: Promise<unknown>;
  inbox: WirePacket[] = [];
  outcomes: DuoOutcome[] = [];
  phase = '';
  battle = '';
  /** Los suyos al empezar, según `BATTLE`, y si alguno ha megaevolucionado. */
  first = '';
  foes: string[] = [];
  mega = false;
  constructor(
    readonly name: string,
    rom: string,
    sav: string,
    outDir: string,
    script = 'xy-game.ts',
    ...more: string[]
  ) {
    this.child = fork(join(__dirname, script), [rom, sav, outDir, ...more], {
      execArgv: process.execArgv,
      stdio: ['ignore', 'ignore', process.env.XY_DEBUG ? 'inherit' : 'ignore', 'ipc'],
    });
    this.ready = new Promise((ok, no) => this.wait.set(0, { ok: ok as never, no }));
    this.child.on('message', (a: { id: number; result?: unknown; error?: string }) => {
      const w = this.wait.get(a.id);
      this.wait.delete(a.id);
      if (a.error) w?.no(new Error(`${name}: ${a.error}`));
      else w?.ok(a.result as never);
    });
    this.child.on('exit', (code) => this.wait.forEach((w) => w.no(new Error(`${name} se ha cerrado (${code})`))));
  }
  ask<T = unknown>(order: O): Promise<T> {
    const id = ++this.next;
    return new Promise<T>((ok, no) => {
      this.wait.set(id, { ok: ok as never, no });
      this.child.send({ id, order });
    });
  }
  state = () => this.ask<S>({ op: 'state' } as O);
  kill = () => this.child.kill();
}
