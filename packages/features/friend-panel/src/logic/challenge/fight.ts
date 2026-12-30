import type { BattleResult, DuoPacket, PlayerBattle } from '@ss-link/family-pokemon';
import { Pipe } from '../duo/pipe';
import type { Action } from './wire';

export type Acknowledgements = Pick<Pipe, 'receive' | 'flush'>;

/** La fila de quien coordina se entrega a ambos motores (ADR 0057 y 0059). */
export class Fight {
  private readonly pipe: Pipe;
  private readonly inbox: DuoPacket[] = [];
  private local: BattleResult | null = null;
  private remoteDone = false;
  private left = false;
  private sentResultAt: number | null = null;

  constructor(
    private readonly game: PlayerBattle,
    private readonly lead: boolean,
    private readonly send: (action: Action) => void,
    private readonly now: () => number,
  ) {
    this.pipe = new Pipe((data) => send({ t: 'data', data }), now);
  }

  receive(msg: Action): void {
    if (this.left) return;
    if (msg.t === 'surrender') return this.depart(false);
    if (msg.t === 'result') this.remoteDone = true;
    if (msg.t !== 'data') return;
    const arrived = this.pipe.receive(msg.data);
    if (this.local) return;
    const fresh = this.lead ? arrived.filter((p) => p.from === 1) : arrived;
    if (this.lead) this.pipe.push(fresh);
    this.inbox.push(...fresh);
  }

  /** Tras cerrar solo quedan confirmaciones. Nunca se reenvía una cola abandonada por una salida. */
  acknowledgements(): Acknowledgements | undefined {
    return !this.left && this.local && this.pipe.drained() ? this.pipe : undefined;
  }

  depart(mine: boolean): void {
    // Tras resolver la partida ya no cabe rendirse. El rival aún puede necesitar confirmaciones.
    if (this.left || (mine && this.local)) return;
    this.left = true;
    if (this.local) return;
    if (mine) {
      this.send({ t: 'surrender' });
      this.game.surrender();
    } else {
      this.game.exchange(this.inbox.splice(0));
      this.game.opponentLeft();
    }
  }

  frame(): BattleResult | null {
    if (!this.local) {
      const out = this.game.exchange(this.inbox.splice(0));
      if (!this.left) {
        if (!this.pipe.push(out)) this.depart(true);
        else if (this.lead) this.inbox.push(...out);
      }
      this.local = this.game.outcome();
    }
    if (this.left) return this.local;
    this.pipe.flush();
    if (!this.local || !this.pipe.drained()) return null;
    if (this.sentResultAt === null) {
      this.sentResultAt = this.now();
      this.send({ t: 'result', result: this.local });
    }
    // El resultado rival es informativo. Una vez vacía la cola no puede retener la partida.
    return this.remoteDone || this.now() - this.sentResultAt >= 5000 ? this.local : null;
  }
}
