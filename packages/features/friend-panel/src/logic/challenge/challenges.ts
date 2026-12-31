import type { Locale } from '@ss-link/core';
import type { BattleOptions, BattleResult, PlayerBattle, PlayerStatus, WirePokemon } from '@ss-link/family-pokemon';
import { texts } from '../../texts';
import { isMine } from '../language';
import { type Acknowledgements, Fight } from './fight';
import { type Action, type ChallengeMsg, optionsOf, parseChallenge, type Route, teamOf } from './wire';

interface Deps {
  locale: Locale;
  game: PlayerBattle;
  name(id: string): string;
  send(to: string, msg: ChallengeMsg): void;
  /** Por qué no se puede ahora, si es por otra cosa que se hace con alguien: un combate en pareja, un intercambio. */
  elsewhere(): string | null;
  now(): number;
}

type Ready = Extract<ChallengeMsg, { t: 'ready' }>;
interface Peer {
  game: string;
  session: string;
  hello?: Ready;
  retired: string[];
  /** A lo sumo un cierre por rival y sesión, independiente del motor y del reto en curso. */
  closed?: { owner: string; n: number; pipe: Acknowledgements };
  last: number;
  /** Lo último mandado: cuántos aptos, hasta dos, y todo lo demás. */
  sent?: { fighters: number; rest: string };
  /** Desde cuándo hay menos aptos de los que se le dijeron. */
  fewerSince?: number;
}

interface Attempt {
  peer: string;
  route: Route;
  options: BattleOptions;
  until: number;
  retryAt?: number;
  counter?: { n: number; options: BattleOptions };
  retryCopy?: () => void;
  step: 'reserving' | 'outgoing' | 'incoming' | 'accepted' | 'confirmed' | 'prepared' | 'starting' | 'fighting';
}

/**
 * Lo que tiene que durar un equipo con menos aptos para avisar de él. Al andar, HG/SS reescribe un momento un Pokémon en
 * cada paso, y mientras tanto no se puede leer: con uno o dos, serían dos mensajes por casilla a cada jugador de la sala.
 */
const FEWER_MS = 500;

const need = (options?: BattleOptions) => (options?.double ? 2 : 1);
const enough = (status: PlayerStatus, options?: BattleOptions) => !status.busy && status.fighters >= need(options);
const validWager = (wager: number, max: number) => wager === max || (wager <= max && wager % 100 === 0);
const same = (a: BattleOptions, b: BattleOptions) => a.double === b.double && a.exp === b.exp && a.wager === b.wager;
const lower = (a: BattleOptions, b: BattleOptions): BattleOptions => ({
  wager: Math.min(a.wager, b.wager),
  exp: a.exp && b.exp,
  double: a.double && b.double,
});

/** Un intento por jugador. El remitente siempre viene del canal de sala (ADR 0059). */
export class Challenges {
  private readonly known = new Map<string, Peer>();
  private current: Attempt | null = null;
  result: BattleResult | null = null;
  private fight: Fight | null = null;
  private revision = 0;
  private serial = 0;

  private readonly t;

  constructor(private readonly deps: Deps) {
    this.t = texts[deps.locale].challenge.reasons;
  }

  peers(players: { id: string; game: string }[]): void {
    for (const [id, peer] of this.known) {
      if (players.some((p) => p.id === id && p.game === peer.game)) continue;
      this.known.delete(id);
      if (this.current?.peer === id) this.leave();
    }
    for (const { id, game } of players) {
      if (this.known.has(id)) continue;
      const peer: Peer = { game, session: crypto.randomUUID(), last: 0, retired: [] };
      this.known.set(id, peer);
      this.announce(id, peer, this.status());
    }
  }

  private status(): PlayerStatus {
    const s = this.deps.game.status();
    const elsewhere = this.deps.elsewhere();
    return elsewhere ? { ...s, busy: elsewhere } : s;
  }

  private announce(id: string, peer: Peer, mine: PlayerStatus): void {
    const rival = this.current?.step === 'fighting' ? this.deps.name(this.current.peer) : null;
    const busy = rival ? this.t.fighting(rival) : this.t.otherChallenge;
    const status = this.current && this.current.peer !== id ? { ...mine, busy } : mine;
    // Solo importa si puede jugar individual o doble. HG/SS puede estar leyendo
    // un Pokémon y alternar entre dos y tres aptos cada fotograma (40 mensajes/s por sala).
    const fighters = Math.min(2, status.fighters);
    const rest = JSON.stringify({ ...status, fighters: 0 });
    if (peer.sent?.rest === rest && fighters < peer.sent.fighters) {
      peer.fewerSince ??= this.deps.now();
      if (this.deps.now() - peer.fewerSince < FEWER_MS) return;
    }
    peer.fewerSince = undefined;
    if (peer.sent?.rest === rest && peer.sent.fighters === fighters) return;
    peer.sent = { fighters, rest };
    this.deps.send(id, {
      v: 1,
      t: 'ready',
      source: peer.session,
      you: id,
      revision: ++this.revision,
      status,
      ...(status.busy ? { lang: this.deps.locale } : {}),
    });
  }

  private hello(id: string, peer: Peer, msg: Ready): void {
    const old = peer.hello;
    if (peer.retired.includes(msg.source)) return;
    if (old?.source === msg.source && (old.revision >= msg.revision || old.you !== msg.you)) return;
    if (!old || old.source !== msg.source) {
      if (this.current?.peer === id) this.leave();
      if (old) peer.retired = [old.source, ...peer.retired.slice(0, 15)];
      peer.closed = undefined;
      peer.last = 0;
      peer.sent = undefined;
    }
    peer.hello = msg;
    this.announce(id, peer, this.status());
  }

  view(id: string) {
    const mine = this.status();
    const other = this.known.get(id)?.hello?.status;
    return {
      reason: this.reason(id),
      max: Math.min(mine.money, other?.money ?? 0),
      double: mine.fighters >= 2 && (other?.fighters ?? 0) >= 2,
    };
  }

  token() {
    const route = this.current?.route;
    // La sesión local distingue a dos rivales aunque ambos elijan el mismo identificador.
    return route && [route.source, route.owner, route.n].join(':');
  }

  pending() {
    const b = this.current;
    return b && { peer: b.peer, step: b.step, options: { ...b.options } };
  }

  reserved(): boolean {
    const step = this.current?.step;
    return !!step && step !== 'outgoing' && step !== 'incoming';
  }

  reason(id: string, options?: BattleOptions): string | null {
    if (this.current) return this.t.pending;
    const hello = this.known.get(id)?.hello;
    const theirs = hello?.status;
    const mine = this.status();
    if (!theirs || theirs.rules !== mine.rules || theirs.format !== mine.format) return this.t.incompatible;
    if (mine.busy) return mine.busy;
    if (theirs.busy) return isMine(hello?.lang, this.deps.locale) ? theirs.busy : this.t.busy(this.deps.name(id));
    if (!enough(mine, options) || !enough(theirs, options)) return this.t.fewPokemon;
    const max = Math.min(mine.money, theirs.money);
    if (options && !validWager(options.wager, max)) return this.t.badWager;
    return null;
  }

  offer(id: string, requested: BattleOptions): boolean {
    const options = optionsOf(requested);
    if (!options || this.reason(id, options)) return false;
    const peer = this.known.get(id)!;
    const route = { source: peer.session, target: peer.hello!.source, owner: peer.session, n: ++this.serial };
    const b = (this.current = { peer: id, route, options, until: this.deps.now() + 30000, step: 'outgoing' });
    this.send(b, { t: 'offer', options });
    return true;
  }

  private send(b: Attempt, action: Action): void {
    this.deps.send(b.peer, { v: 1, ...b.route, ...action });
  }

  private incoming(id: string, peer: Peer, msg: Route & { options: BattleOptions }): void {
    if (msg.n <= peer.last) return;
    peer.last = msg.n;
    const route = { source: msg.target, target: msg.source, owner: msg.owner, n: msg.n };
    const b: Attempt = { peer: id, route, options: msg.options, until: this.deps.now() + 30000, step: 'incoming' };
    const mine = this.current;
    if (mine?.peer === id && mine.step === 'outgoing') {
      const limit = Math.min(this.status().money, peer.hello!.status.money);
      if (!validWager(b.options.wager, limit)) return this.send(b, { t: 'reject' });
      // Ambos han dicho que sí. Solo cambia el intento de quien recibe el reto ganador.
      const options = lower(mine.options, b.options);
      if (peer.hello!.you < id) {
        mine.counter = { n: msg.n, options: msg.options };
        mine.options = options;
        return;
      }
      b.counter = { n: mine.route.n, options: mine.options };
      b.options = options;
      b.until = mine.until;
      this.current = b;
      return this.answer(true);
    }
    if (this.reason(id, b.options)) return this.send(b, { t: 'busy' });
    this.current = b;
  }

  private expire(): void {
    const b = this.current;
    if (!b || b.step === 'fighting') return;
    if (this.deps.now() >= b.until) return this.abort();
    if (this.reserved()) return;
    const other = this.known.get(b.peer)?.hello?.status;
    const mine = this.status();
    if (!other || mine.rules !== other.rules || mine.format !== other.format || !enough(mine, b.options) || !enough(other, b.options)) this.cancel();
  }

  private reserve(b: Attempt, ready: (team: WirePokemon[], money: number) => void): void {
    // HG/SS puede estar modificando un Pokémon justo cuando llega la respuesta.
    // Solo se vuelve a pedir una copia si no se obtuvo ninguna y el mapa sigue libre.
    b.step = 'reserving';
    b.until = this.deps.now() + 30000;
    let attempts = 12;
    const copy = () => {
      const mine = this.status();
      if (!enough(mine, b.options)) return this.cancel();
      const raw = this.deps.game.reserve();
      if (!raw && --attempts > 0) {
        b.retryCopy = copy;
        return;
      }
      b.retryCopy = undefined;
      const team = teamOf(raw);
      if (!team || team.length < need(b.options)) return this.cancel();
      ready(team, mine.money);
    };
    copy();
  }

  answer(yes: boolean): void {
    this.expire();
    const b = this.current;
    if (b?.step !== 'incoming') return;
    if (!yes) {
      this.send(b, { t: 'reject' });
      return this.leave();
    }
    this.reserve(b, (team, money) => {
      b.step = 'accepted';
      // Repite la oferta secundaria por si solo llegó la de quien coordina.
      this.send(b, { t: 'accept', money, team, options: b.options, ...(b.counter ? { counter: b.counter } : {}) });
      b.options = { ...b.options, wager: Math.min(b.options.wager, money) };
    });
  }

  cancel(): void {
    // Con la salida en vuelo, el rival puede estar jugando ya.
    if (this.current?.step !== 'starting') this.abort();
  }

  private abort(): void {
    const b = this.current;
    if (!b || b.step === 'fighting') return;
    this.send(b, { t: 'cancel' });
    this.leave();
  }

  surrender(): void {
    this.fight?.depart(true);
  }

  dispose(): void {
    if (this.fight) this.surrender();
    else this.abort();
  }

  private start(b: Attempt): void {
    b.step = 'fighting';
    this.result = null;
    this.fight = new Fight(this.deps.game, b.route.owner === b.route.source, (action) => this.send(b, action), this.deps.now);
    this.deps.game.start();
  }

  private leave(): void {
    if (this.fight) return this.fight.depart(false);
    if (this.reserved()) this.deps.game.cancel();
    this.current = null;
  }

  receive(id: string, raw: unknown): void {
    const peer = this.known.get(id);
    if (!peer) return;
    const msg = parseChallenge(raw);
    if (!msg) return;
    if (msg.t === 'ready') return this.hello(id, peer, msg);
    if (msg.source !== peer.hello?.source || msg.target !== peer.session) return;
    const closed = peer.closed;
    if (closed && closed.owner === msg.owner && closed.n === msg.n) {
      if (msg.t === 'data') closed.pipe.receive(msg.data);
      return;
    }
    this.expire();
    if (msg.t === 'offer') return this.incoming(id, peer, msg);
    const b = this.current;
    if (!b || b.peer !== id || b.route.owner !== msg.owner || b.route.n !== msg.n) return;
    if (this.fight) {
      // Si se perdió el acuse, confirmar otra vez sin volver a arrancar.
      if (msg.t === 'start' && b.route.owner === msg.source) return this.send(b, { t: 'started' });
      if (msg.t === 'cancel') return this.fight.depart(false);
      return this.fight.receive(msg);
    }
    if (msg.t === 'cancel' || ((msg.t === 'reject' || msg.t === 'busy') && b.step === 'outgoing')) return this.leave();

    const game = this.deps.game;
    if (msg.t === 'accept' && b.step === 'outgoing') {
      if (b.counter && (!msg.counter || b.counter.n !== msg.counter.n || !same(b.counter.options, msg.counter.options))) return this.cancel();
      if (msg.counter && !b.counter) {
        const { n, options } = msg.counter;
        if (peer.hello.you >= id || n <= peer.last || !validWager(options.wager, Math.min(this.status().money, peer.hello.status.money))) return this.cancel();
        peer.last = n;
        b.options = lower(b.options, options);
      }
      if (!same(msg.options, b.options) || msg.team.length < need(b.options)) return this.cancel();
      this.reserve(b, (team, money) => {
        b.step = 'confirmed';
        b.options.wager = Math.min(b.options.wager, msg.money, money);
        if (!game.prepare(0, b.options, msg.team)) return this.cancel();
        this.send(b, { t: 'confirm', options: b.options, team });
      });
    } else if (msg.t === 'confirm' && b.step === 'accepted') {
      const agreed = lower(b.options, msg.options);
      if (msg.team.length < need(b.options) || !same(msg.options, { ...b.options, wager: agreed.wager })) return this.cancel();
      b.options = msg.options;
      if (!game.prepare(1, b.options, msg.team)) return this.cancel();
      b.step = 'prepared';
      this.send(b, { t: 'prepared' });
    } else if (msg.t === 'prepared' && b.step === 'confirmed') {
      b.step = 'starting';
      this.requestStart(b);
    } else if (msg.t === 'start' && b.step === 'prepared') {
      this.start(b);
      this.send(b, { t: 'started' });
    } else if (b.step === 'starting' && (msg.t === 'started' || msg.t === 'surrender')) {
      // La rendición también confirma que el otro llegó a arrancar.
      this.start(b);
      if (msg.t === 'surrender') this.leave();
    }
  }

  private requestStart(b: Attempt): void {
    b.retryAt = this.deps.now() + 1000;
    this.send(b, { t: 'start' });
  }

  frame(): void {
    this.expire();
    this.current?.retryCopy?.();
    const b = this.current;
    if (b?.step === 'starting' && this.deps.now() >= b.retryAt!) this.requestStart(b);
    const result = this.fight?.frame();
    if (result && b && this.fight) {
      const peer = this.known.get(b.peer);
      const pipe = this.fight.acknowledgements();
      if (pipe && peer?.hello?.source === b.route.target) {
        peer.closed = { owner: b.route.owner, n: b.route.n, pipe };
      }
      this.result = result;
      this.fight = null;
      this.current = null;
    }
    if (!this.known.size) return;
    const mine = this.status();
    for (const [id, peer] of this.known) {
      peer.closed?.pipe.flush();
      this.announce(id, peer, mine);
    }
  }
}
