// Un juego de verdad en su propio proceso (player.ts, ADR 0005), y cómo darle órdenes. Lo usan las pruebas con el juego
// real que necesitan luchar, a solas o en pareja (cli.ts).
import { UnavailableTest } from '../game';
import { type ChildProcess, fork } from 'node:child_process';
import { join } from 'node:path';
import type { DuoChallenge, DuoOutcome, DuoPhase } from '@ss-link/family-pokemon';
import type { TestData } from '../engines';
import { LAUNCHER } from '../rust/inside';
import type { Answer, Order, WirePacket } from './orders';

export type Point = [number, number];
interface Turn {
  out: WirePacket[];
  phase: DuoPhase;
  challenge: DuoChallenge | null;
  outcome: DuoOutcome | null;
}
export interface Save {
  run: string;
  money: number;
  mons: { pid: number; species: number; level: number; hp: number; maxHp: number; egg: boolean; exp: number; evs: number; moves: string; ot?: number }[];
}

export class Player {
  /** Si los juegos que se abran dibujan. Quien no vaya a pedir capturas lo quita, y van más deprisa. */
  static draws = true;
  /** Los nombres de quienes juegan con el texto instantáneo (ADR 0068): «A», «B» o «AB». */
  static instantText = '';
  /** Los pasos del arranque al mapa. Los cambia quien prueba un juego con otra entrada (`TestData.toTheMap`). */
  static toTheMap: NonNullable<TestData['toTheMap']> = [
    { wait: 400 },
    { press: 'START', after: 120 },
    { press: 'A', after: 120 },
    { press: 'A', after: 120 },
    { press: 'A', after: 200 },
    { press: 'A', after: 300 },
    { press: 'B', after: 60 },
  ];
  private readonly child: ChildProcess;
  private next = 0;
  private readonly waiting = new Map<number, { ok(v: unknown): void; no(e: Error): void }>();
  readonly label: Promise<string>;
  phase: DuoPhase = 'idle';
  challenge: DuoChallenge | null = null;
  outcome: DuoOutcome | null = null;
  inbox: WirePacket[] = [];
  /** Fotogramas en los que ha mandado algo. */
  sent: number[] = [];

  constructor(
    readonly name: string,
    rom: string,
    sav: string,
    speed = 1,
  ) {
    // Lo que escribe el núcleo no interesa, y son cientos de líneas.
    this.child = fork(
      LAUNCHER,
      [join(__dirname, 'player.ts'), rom, sav, String(speed), Player.draws ? 'yes' : 'no', Player.instantText.includes(name[0]) ? 'instant' : 'typed'],
      { execArgv: process.execArgv, stdio: ['ignore', 'ignore', process.env.DUO_DEBUG ? 'inherit' : 'ignore', 'ipc'] },
    );
    this.label = new Promise((ok, no) => this.waiting.set(0, { ok: (v) => ok(v as string), no }));
    this.child.on('message', (a: Answer) => {
      const w = this.waiting.get(a.id);
      this.waiting.delete(a.id);
      if ('error' in a) w?.no(a.skipped ? new UnavailableTest(a.error) : new Error(`${name}: ${a.error}`));
      else w?.ok(a.result);
    });
    this.child.on('exit', (code) => this.waiting.forEach((w) => w.no(new Error(`${name} se ha cerrado (${code})`))));
  }

  ask<T = unknown>(order: Order): Promise<T> {
    const id = ++this.next;
    return new Promise<T>((ok, no) => {
      this.waiting.set(id, { ok: (v) => ok(v as T), no });
      this.child.send({ id, order });
    });
  }

  async run(frames: number, keys?: string[], touch?: Point): Promise<WirePacket[]> {
    const turn = await this.ask<Turn>({ op: 'run', frames, keys, touch, packets: this.inbox.splice(0) });
    this.phase = turn.phase;
    this.challenge = turn.challenge;
    this.outcome ??= turn.outcome;
    return turn.out;
  }

  async boot(): Promise<void> {
    for (const step of Player.toTheMap) {
      if ('press' in step) await this.ask({ op: 'run', frames: 6, keys: [step.press], engine: false });
      await this.ask({ op: 'run', frames: 'press' in step ? step.after : step.wait, engine: false });
    }
  }
  kill = () => this.child.kill();
}
