// Poner de acuerdo a dos jugadores para cambiarse un Pokémon (ADR 0082). Aquí no se toca el juego: lo hace el motor con
// `TRADE`, y solo cuando los dos juegos están parados con los dos mismos Pokémon.
import type { Locale } from '@ss-link/core';
import { monOfWire, type Trade, type TradeState, type TradeStatus, type WirePokemon } from '@ss-link/family-pokemon';
import type { TradePanel } from '../../messages';
import { texts } from '../../texts';
import { isMine } from '../language';
import { type Deal, parseTrade, type TradeAction, type TradeMsg, type TradeRoute } from './wire';

interface Deps {
  locale: Locale;
  game: Trade;
  name(id: string): string;
  send(to: string, msg: TradeMsg): void;
  /** Por qué no se puede ahora, si es por otra cosa que se hace con alguien: un reto, un combate en pareja. */
  elsewhere(): string | null;
  /** Algo que contar un momento. */
  tell(notice: string): void;
  now(): number;
}

type Ready = Extract<TradeMsg, { t: 'ready' }>;

interface Peer {
  game: string;
  session: string;
  hello?: Ready;
  /** Su última petición: las anteriores llegan tarde. */
  last: number;
  sent?: string;
  /** El último cambio que mi juego empezó con él: si aún pregunta, es que no le llegó la respuesta. */
  started?: { owner: string; n: number; deal: Deal };
}

interface Offer {
  round: number;
  rev: number;
  mon: WirePokemon | null;
}

interface Session {
  peer: string;
  /** Cuando sale de la sala ya no se le puede preguntar. */
  name: string;
  route: TradeRoute;
  until: number;
  step: 'outgoing' | 'incoming' | 'choosing' | 'preparing' | 'trading';
  round: number;
  /** Lo que ofrezco: el hueco, el Pokémon tal como estaba y el número de oferta. */
  slot: number | null;
  mine: Offer;
  theirs: Offer;
  confirmed: boolean;
  theirConfirm: Deal | null;
  /** Lo acordado, mientras se hace. */
  deal?: { given: WirePokemon; received: WirePokemon; ids: Deal };
  tries: number;
  /** Cuándo se vuelve a decir que mi juego está parado, y hasta cuándo se espera al suyo. */
  again: number;
  patience: number;
  /** Se ha ido mientras mi juego lo hacía: al acabar, se cierra. */
  gone?: boolean;
}

const ASK_MS = 30_000;
const REPEAT_MS = 1000;
/** Con mi juego parado, cuánto se espera a que el suyo lo esté: pasado, algo ha ido mal en el suyo. */
const PREPARE_MS = 60_000;
/** Lo último de ese tiempo ya no se dice que está parado: si el suyo empezase con eso, el mío podría haberse soltado. */
const QUIET_MS = 10_000;
/** Cuántos fotogramas se intenta preparar el juego: puede tener un Pokémon a medio descifrar. */
const PREPARE_TRIES = 60;
/** Cada cuántos fotogramas se mira si el Pokémon ofrecido sigue igual. */
const LOOK_EVERY = 10;

const nothing = (round: number, rev: number): Offer => ({ round, rev, mon: null });
const mirrored = (a: Deal, b: Deal) => a.round === b.round && a.mine === b.yours && a.yours === b.mine;
/** Lo primero de un Pokémon, sin cifrar: basta para saber si es el mismo aunque haya cambiado por dentro. */
const sameMon = (a: WirePokemon, b: WirePokemon) => monOfWire(a)?.pid === monOfWire(b)?.pid;

/** Un intercambio a la vez. El remitente siempre viene del canal de la sala. */
export class Trades {
  private readonly known = new Map<string, Peer>();
  private current: Session | null = null;
  private revision = 0;
  private serial = 0;
  private frames = 0;
  private readonly t;

  constructor(private readonly deps: Deps) {
    this.t = texts[deps.locale].trade;
  }

  /** Hay una petición, mía o suya, o un intercambio. */
  get open(): boolean {
    return this.current !== null;
  }

  /** El juego está parado o haciéndolo: nadie más puede tocarlo. */
  get running(): boolean {
    return this.current?.step === 'preparing' || this.current?.step === 'trading';
  }

  peers(players: { id: string; game: string }[]): void {
    for (const [id, peer] of this.known) {
      if (players.some((p) => p.id === id && p.game === peer.game)) continue;
      this.known.delete(id);
      if (this.current?.peer === id) this.left();
    }
    for (const { id, game } of players) {
      if (this.known.has(id)) continue;
      const peer: Peer = { game, session: crypto.randomUUID(), last: 0 };
      this.known.set(id, peer);
      this.announce(id, peer, this.status());
    }
  }

  private status(): TradeStatus {
    const status = this.deps.game.status();
    const elsewhere = this.deps.elsewhere();
    return elsewhere ? { ...status, busy: elsewhere } : status;
  }

  private announce(id: string, peer: Peer, mine: TradeStatus): void {
    // Con quien se cambia, el juego se para a ratos: eso no es estar ocupado para él.
    const busy = !this.current ? mine.busy : this.current.peer === id ? null : this.t.reasons.trading;
    const status = { ...mine, busy };
    const json = JSON.stringify(status);
    if (peer.sent === json) return;
    peer.sent = json;
    this.deps.send(id, { v: 1, t: 'ready', source: peer.session, you: id, revision: ++this.revision, status, lang: this.deps.locale });
  }

  private hello(id: string, peer: Peer, msg: Ready): void {
    const old = peer.hello;
    if (old?.source === msg.source && old.revision >= msg.revision) return;
    if (old?.source !== msg.source) {
      if (old && this.current?.peer === id) this.left();
      [peer.last, peer.sent, peer.started] = [0, undefined, undefined];
    }
    peer.hello = msg;
    this.announce(id, peer, this.status());
  }

  /** Por qué no se le puede pedir, o null. `asked`: por qué no se le puede decir que sí, si lo pide él. */
  reason(id: string, asked = false): string | null {
    const { reasons } = this.t;
    if (this.current) return reasons.trading;
    const hello = this.known.get(id)?.hello;
    const mine = this.status();
    if (hello?.status.rules !== mine.rules || hello.status.format !== mine.format) return reasons.incompatible;
    if (mine.busy) return mine.busy;
    if (!mine.trainer) return reasons.notStarted;
    if (asked && hello.status.trainer) return null; // si pide, está libre: el aviso de que lo está puede llegar después
    if (hello.status.busy || !hello.status.trainer)
      return hello.status.busy && isMine(hello.lang, this.deps.locale) ? `${this.deps.name(id)}: ${hello.status.busy}` : reasons.busy(this.deps.name(id));
    return null;
  }

  panel(): TradePanel | null {
    const s = this.current;
    if (!s) return null;
    const base = { peer: s.peer, token: this.token(s) };
    if (s.step === 'incoming' || s.step === 'outgoing') return { ...base, step: s.step };
    if (s.step !== 'choosing') return { ...base, step: s.step };
    const { game } = this.deps;
    const party = game.party() ?? [];
    const theirs = s.theirs.round === s.round && s.theirs.mon ? { mon: monOfWire(s.theirs.mon)!, refused: game.refuses(s.theirs.mon) } : null;
    return {
      ...base,
      step: 'choosing',
      party: party.map(({ wire, blocked }) => ({ mon: monOfWire(wire)!, blocked })),
      chosen: s.slot,
      theirs,
      confirmed: s.confirmed,
      theyConfirmed: this.agreed(s),
      waiting: s.theirs.round < s.round,
      busy: s.confirmed ? null : game.status().busy,
    };
  }

  /** La sesión propia distingue a dos jugadores que hayan elegido el mismo identificador. */
  private token = ({ route }: Session) => [route.source, route.owner, route.n].join(':');

  private send(s: Pick<Session, 'peer' | 'route'>, action: TradeAction): void {
    this.deps.send(s.peer, { v: 1, ...s.route, ...action });
  }

  private begin(peer: string, route: TradeRoute, step: Session['step']): Session {
    const now = this.deps.now();
    return (this.current = {
      peer,
      name: this.deps.name(peer),
      route,
      step,
      until: now + ASK_MS,
      round: 1,
      slot: null,
      mine: nothing(1, 0),
      theirs: nothing(1, 0),
      confirmed: false,
      theirConfirm: null,
      tries: 0,
      again: 0,
      patience: 0,
    });
  }

  ask(id: string): boolean {
    if (this.reason(id) !== null) return false;
    const peer = this.known.get(id)!;
    const route = { source: peer.session, target: peer.hello!.source, owner: peer.session, n: ++this.serial };
    this.send(this.begin(id, route, 'outgoing'), { t: 'ask' });
    return true;
  }

  /** La ventana contesta al intento que ha visto. */
  answer(token: string, yes: boolean): void {
    const s = this.current;
    if (s?.step !== 'incoming' || this.token(s) !== token) return;
    this.send(s, { t: yes ? 'accept' : 'reject' });
    if (yes) s.step = 'choosing';
    else this.current = null;
  }

  /** Retirar la petición o irse. Con el juego parado ya no: el del otro puede haber empezado. */
  close(token: string): void {
    const s = this.current;
    if (!s || this.token(s) !== token || this.running) return;
    if (s.step === 'incoming') return this.answer(token, false);
    // Si el último cambio lo ha hecho mi juego y el suyo aún no lo sabe, tiene que saberlo antes de que me vaya.
    const done = this.known.get(s.peer)?.started;
    if (done && done.owner === s.route.owner && done.n === s.route.n) this.send(s, { t: 'prepared', go: true, ...done.deal });
    this.send(s, { t: 'cancel' });
    this.current = null;
  }

  choose(token: string, slot: number | null): void {
    const s = this.current;
    if (s?.step !== 'choosing' || this.token(s) !== token || slot === s.slot) return;
    const mon = slot === null ? null : this.deps.game.party()?.[slot];
    if (mon === undefined || (mon && mon.blocked !== null)) return;
    this.offer(s, slot, mon?.wire ?? null);
  }

  /**
   * Con número nuevo, aunque sea el mismo Pokémon: también para retirar un sí. Lo que aún viaja del intento anterior (un sí,
   * un «estoy parado») lleva los números viejos y ya no vale; si valiera, un juego podría empezar con el otro suelto.
   */
  private offer(s: Session, slot: number | null, mon: WirePokemon | null): void {
    s.slot = mon ? slot : null;
    s.mine = { round: s.round, rev: s.mine.rev + 1, mon };
    s.confirmed = false;
    this.send(s, { t: 'offer', ...s.mine });
  }

  confirm(token: string, on: boolean): void {
    const s = this.current;
    if (s?.step !== 'choosing' || this.token(s) !== token || s.confirmed === on) return;
    if (on) {
      const theirs = s.theirs.round === s.round ? s.theirs.mon : null;
      if (!s.mine.mon || !theirs || this.deps.game.refuses(theirs) !== null || this.deps.game.status().busy !== null) return;
    }
    if (!on) return this.offer(s, s.slot, s.mine.mon);
    s.confirmed = true;
    this.send(s, { t: 'confirm', ...this.ids(s) });
    if (this.agreed(s)) this.prepare(s);
  }

  private ids = (s: Session): Deal => ({ round: s.round, mine: s.mine.rev, yours: s.theirs.rev });

  /** Ha dicho que sí a estos dos Pokémon. */
  private agreed = (s: Session): boolean => s.theirConfirm !== null && mirrored(s.theirConfirm, this.ids(s));

  private prepare(s: Session): void {
    s.step = 'preparing';
    s.deal = { given: s.mine.mon!, received: s.theirs.mon!, ids: this.ids(s) };
    [s.tries, s.again, s.patience] = [PREPARE_TRIES, 0, this.deps.now() + PREPARE_MS];
    this.tryPrepare(s);
  }

  private tryPrepare(s: Session): void {
    const partner = this.known.get(s.peer)?.hello?.status.trainer;
    if (partner && this.deps.game.prepare(s.slot!, s.deal!.given, s.deal!.received, partner)) s.tries = 0;
    else if (--s.tries <= 0) this.unprepared(s);
  }

  /** Uno de los dos no va a hacerlo. Se le dice siempre al otro: se suelta, y no da por bueno el sí de antes. */
  private unprepared(s: Session): void {
    this.deps.game.cancel();
    s.step = 'choosing';
    s.deal = undefined;
    this.offer(s, s.slot, s.mine.mon);
    this.deps.tell(this.t.news.notReady);
  }

  /** Mientras se prepara o se hace, en cada fotograma. */
  private advance(s: Session): void {
    if (s.step === 'preparing' && s.tries > 0) return this.tryPrepare(s);
    const state = this.deps.game.state();
    if (s.step === 'trading') return void (state !== 'trading' && this.finish(s, state));
    if (state === 'idle') return this.unprepared(s);
    const now = this.deps.now();
    if (state !== 'held') return;
    if (now >= s.patience) return this.unprepared(s);
    if (now < s.again || now >= s.patience - QUIET_MS) return;
    s.again = now + REPEAT_MS;
    this.send(s, { t: 'prepared', go: false, ...s.deal!.ids });
  }

  private go(s: Session): void {
    if (!this.deps.game.go()) return; // se verá en el siguiente fotograma
    s.step = 'trading';
    const { owner, n } = s.route;
    const peer = this.known.get(s.peer);
    if (peer) peer.started = { owner, n, deal: s.deal!.ids };
    this.send(s, { t: 'prepared', go: true, ...s.deal!.ids });
    this.deps.tell(this.t.news.saving);
  }

  private finish(s: Session, state: TradeState): void {
    this.deps.game.cancel(); // olvida el resultado
    if (state === 'unsaved') this.deps.tell(this.t.news.unsaved);
    if (state === 'failed') this.deps.tell(this.t.news.failed);
    if (s.gone || state === 'failed') {
      if (!s.gone) this.send(s, { t: 'cancel' });
      this.current = null;
      return;
    }
    // Otra vuelta, si quieren. Lo que haya ofrecido ya para ella vale; lo de esta, no.
    s.round++;
    s.step = 'choosing';
    s.deal = undefined;
    this.offer(s, null, null);
  }

  /** El otro ya no está, o se va. */
  private left(): void {
    const s = this.current;
    if (!s) return;
    if (s.step === 'trading') return void (s.gone = true); // lo acordado se acaba
    if (s.step === 'preparing') this.deps.game.cancel();
    if (s.step !== 'incoming') this.deps.tell(this.t.news.left(s.name));
    this.current = null;
  }

  receive(id: string, raw: unknown): void {
    const peer = this.known.get(id);
    const msg = peer && parseTrade(raw);
    if (!peer || !msg) return;
    if (msg.t === 'ready') return this.hello(id, peer, msg);
    if (msg.source !== peer.hello?.source || msg.target !== peer.session) return;
    if (msg.t === 'ask') return this.asked(id, peer, msg);
    const s = this.current;
    if (msg.t === 'prepared' && !msg.go) {
      const { started } = peer;
      // Mi juego ya lo hizo, aunque esto se haya cerrado: el suyo tiene que hacerlo también.
      if (started && started.owner === msg.owner && started.n === msg.n && mirrored(started.deal, msg))
        return this.send({ peer: id, route: this.back(msg) }, { t: 'prepared', go: true, ...started.deal });
    }
    if (s?.peer !== id || s.route.owner !== msg.owner || s.route.n !== msg.n) {
      if (msg.t === 'offer' || msg.t === 'confirm') this.send({ peer: id, route: this.back(msg) }, { t: 'cancel' });
      return;
    }
    switch (msg.t) {
      case 'accept':
        if (s.step === 'outgoing') s.step = 'choosing';
        return;
      case 'reject':
      case 'busy':
        if (s.step !== 'outgoing') return;
        this.deps.tell(this.t.news[msg.t](this.deps.name(id)));
        this.current = null;
        return;
      case 'cancel':
        return this.left();
      case 'offer':
        if (msg.round < s.theirs.round || msg.rev <= s.theirs.rev) return;
        s.theirs = { round: msg.round, rev: msg.rev, mon: msg.mon };
        if (s.step === 'choosing') s.confirmed = false;
        else if (s.step === 'preparing' && msg.round === s.round) this.unprepared(s); // ha cambiado o se ha echado atrás antes de ver mi sí, o su juego no ha podido
        return;
      case 'confirm':
        s.theirConfirm = { round: msg.round, mine: msg.mine, yours: msg.yours };
        if (s.step === 'choosing' && s.confirmed && this.agreed(s)) this.prepare(s);
        return;
      case 'prepared':
        if (s.step === 'preparing' && s.deal && mirrored(s.deal.ids, msg) && this.deps.game.state() === 'held') this.go(s);
    }
  }

  /** La ruta para contestar a ese mensaje. */
  private back = ({ source, target, owner, n }: TradeRoute): TradeRoute => ({ source: target, target: source, owner, n });

  private asked(id: string, peer: Peer, msg: TradeRoute): void {
    if (msg.n <= peer.last) return;
    peer.last = msg.n;
    const route = this.back(msg);
    const s = this.current;
    if (s?.peer === id && s.step === 'outgoing') {
      // Se lo han pedido los dos a la vez: los dos han dicho que sí. Vale la petición del número de sala más bajo.
      if (peer.hello!.you < id) s.step = 'choosing';
      else this.send(this.begin(id, route, 'choosing'), { t: 'accept' });
      return;
    }
    if (this.reason(id, true) !== null) return this.send({ peer: id, route }, { t: 'busy' });
    this.begin(id, route, 'incoming');
  }

  /** En cada fotograma. */
  frame(): void {
    const s = this.current;
    if (s) this.follow(s);
    if (!this.known.size) return;
    const mine = this.status();
    for (const [id, peer] of this.known) this.announce(id, peer, mine);
  }

  private follow(s: Session): void {
    if (s.step === 'preparing' || s.step === 'trading') return this.advance(s);
    if (s.step !== 'choosing') {
      if (this.deps.now() < s.until) return;
      this.send(s, { t: 'cancel' });
      if (s.step === 'outgoing') this.deps.tell(this.t.news.noAnswer(this.deps.name(s.peer)));
      this.current = null;
      return;
    }
    if (s.slot === null || ++this.frames % LOOK_EVERY !== 0) return;
    // Lo que se ofrece es ese Pokémon tal como está: si cambia (un objeto, los PS), es otra oferta.
    const party = this.deps.game.party();
    if (!party) return;
    const now = party[s.slot];
    if (now && now.blocked === null && now.wire.data === s.mine.mon!.data) return;
    const same = now && now.blocked === null && sameMon(now.wire, s.mine.mon!);
    this.offer(s, same ? s.slot : null, same ? now.wire : null);
  }

  dispose(): void {
    const s = this.current;
    if (!s) return;
    if (s.step !== 'trading') {
      if (s.step === 'preparing') this.deps.game.cancel();
      this.send(s, { t: 'cancel' });
    }
    this.current = null;
  }
}
