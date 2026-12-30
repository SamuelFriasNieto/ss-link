// Los combates de la historia con la pareja (ADR 0038 y 0057): a quien reta un entrenador, la app le pregunta a su pareja
// si se une, y lleva los paquetes de un juego al otro. Aquí se decide con quién y cuándo; lo que pasa dentro del juego es
// del motor (`DuoBattle`).
//
// El retado pone el orden: lo suyo y lo que le llega del compañero va a los dos juegos en la misma fila. Por eso, si el
// compañero se va, al retado no le falta nada.
import type { Locale } from '@ss-link/core';
import type { DuoBattle, DuoChallenge, DuoIntro, DuoOutcome, DuoPacket, DuoSettings, DuoWild } from '@ss-link/family-pokemon';
import type { DuoBattlePanel } from '../../messages';
import { texts } from '../../texts';
import type { Texts } from '../../texts/es';
import { isMine } from '../language';
import { Pipe } from './pipe';
import { BATTLE_VERSION, type BattleMsg, parseBattleMsg } from './wire';

/** Cuánto se espera a que la pareja conteste y su mapa quede libre. */
export const INVITE_MS = 60_000;
/** Con unos salvajes no se pregunta: si la pareja no contesta en este tiempo, a solas (ADR 0050). */
export const WILD_ANSWER_MS = 3000;
/** Un corte más corto que esto solo se nota como una espera. */
export const LOST_MS = 20_000;
/** Cada cuánto se mira si hay con quién luchar: descifrar el equipo cuesta. */
const ABLE_EVERY_MS = 1000;

export interface BattlesDeps {
  locale: Locale;
  /** Los combates en pareja del juego cargado, o null si no los tiene. */
  duel: () => DuoBattle | null;
  settings: () => DuoSettings;
  /** La pareja, si está en la sala y la pareja es mutua. */
  partner: () => { id: string; name: string } | null;
  send: (to: string, msg: BattleMsg) => void;
  /** Unirse sin preguntar. */
  always: { get(): boolean; set(on: boolean): void };
  /** «Unirme a los salvajes de mi pareja» (ADR 0050): sin ella, como si estuviera apagada. */
  joinWild?: { get(): boolean; set(on: boolean): void };
  /** Si la pareja está cerca: en el mismo mapa y a 8 casillas o menos. Sin ella, nunca. */
  near?: () => boolean;
  tell: (news: string) => void;
  now?: () => number;
  /** Desde que acepta un reto hasta que el motor termina de restaurar la partida. */
  reserved?: () => boolean;
  /**
   * Los ajustes de los combates que acaben a solas (ADR 0047): los de la pareja si la hay, los propios si no, o null para
   * dejarlos como en el juego. Sin ella, null.
   */
  solo?: () => DuoSettings | null;
}

type Step =
  | 'asking' // el retado, esperando respuesta
  | 'coming' // ha dicho que sí, y falta que su mapa quede libre
  | 'asked' // el compañero, con la pregunta delante
  | 'joining' // ha dicho que sí, y espera a su mapa
  | 'fighting'
  | 'closing'; // el retado ya ha acabado, pero el otro aún necesita sus últimos paquetes

interface Battle {
  id: string;
  side: 0 | 1;
  step: Step;
  until: number;
  trainers: number[];
  names: string[];
  scene?: number;
  wild?: DuoWild;
  /** Con entrenadores, la entrada y la música del combate del retado. */
  intro?: DuoIntro;
  /** El contrario que reta a cada uno en su juego, y si la partida de quien invita ya lo ha superado (ADR 0057). */
  seat?: string;
  cleared?: boolean;
  /** Este juego es el compañero desde su propio combate retenido ante ese contrario. */
  beside?: true;
  partnerName: string;
  pipe: Pipe | null;
  /** Lo que falta por dar al juego propio, en orden. */
  inbox: DuoPacket[];
  lostAt: number | null;
  /** El otro se ha ido, y el juego sigue sin él. */
  alone: boolean;
}

/** Lo que ha ganado cada uno y quién sube de nivel. Sin la experiencia (otro motor), solo quién sube. */
function gainsOf(t: Texts['battle'], levels: DuoOutcome['levels'], exp: DuoOutcome['exp']): string {
  if (!exp) return levels.map((l) => t.levels(l.name, l.level)).join('');
  return exp.map(({ name, exp: points, level }) => t.gains(name, points, level)).join('');
}

function newsOf(t: Texts['battle'], { result, names, trainers, prize, levels, exp, caught = [] }: DuoOutcome): string | null {
  if (result === 'void') return null;
  const ups = gainsOf(t, levels, exp);
  if (result === 'lost') return t.lost(names, trainers.length === 0, ups);
  if (trainers.length === 0) {
    const news = `${caught.length > 0 ? t.caught(caught) : ''}${ups}`.trim();
    return news ? t.save(news) : null;
  }
  return t.won(names, prize, ups);
}

export class DuoBattles {
  private battle: Battle | null = null;
  /** Lo último que ha dicho la pareja de sí misma. */
  private them: { id: string; able: boolean; battle: string | null; why?: string; lang?: string; wild?: true; ahead?: string[] } | null = null;
  /** Si este juego puede luchar y, con `ahead`, los contrarios compartidos que le quedan por delante (ADR 0057). */
  private able: { at: number; yes: boolean; why?: string; ahead: string[] } = { at: -Infinity, yes: false, ahead: [] };
  /** La última invitación rechazada por estar ocupado: a las repetidas no se contesta otra vez. */
  private refused = '';
  /** La última invitación de la pareja ante un contrario compartido (ADR 0057): mientras espera, no está ocupada para él. */
  private theirSeat: { id: string; seat: string } | null = null;
  /**
   * La pareja espera retenida ante un contrario que este juego aún tiene por delante (ADR 0057): no se le pregunta, se le
   * avisa en el panel, y entra a su lado al llegar. Va aparte del combate propio, para seguir jugando mientras. `from`: quién
   * invita, con su id de la sala; `seen`: ya se ha visto su `ready` en ese combate; `missing`: las lecturas seguidas en las
   * que ese contrario no estaba por delante, y `at`, la última.
   */
  private awaited: { id: string; challenge: DuoChallenge; from: { id: string; name: string }; seen: boolean; missing: number; at: number } | null = null;
  private told = '';
  private shown = '';
  private readonly listeners = new Set<() => void>();
  private readonly now: () => number;
  private readonly t: Texts['battle'];

  constructor(private readonly deps: BattlesDeps) {
    this.now = deps.now ?? (() => Date.now());
    this.t = texts[deps.locale].battle;
  }

  onChange(cb: () => void): { dispose(): void } {
    this.listeners.add(cb);
    return { dispose: () => this.listeners.delete(cb) };
  }

  /** Por qué no hay combates en pareja, si es por algo que dura: lo propio, o lo de la pareja. */
  reason(): string | null {
    if (this.able.why) return this.able.why;
    const partner = this.deps.partner();
    if (!partner || this.them?.id !== partner.id || this.them.able || !this.them.why) return null;
    return isMine(this.them.lang, this.deps.locale) ? this.t.partnerWhy(partner.name, this.them.why) : this.t.partnerCannot(partner.name);
  }

  occupied(): boolean {
    const duel = this.deps.duel();
    return !!this.battle || (!!duel && duel.phase() !== 'idle');
  }

  panel(): DuoBattlePanel | null {
    const b = this.battle;
    if (b?.wild && b.step !== 'fighting' && b.step !== 'closing') return null; // con unos salvajes no se pregunta ni se espera
    if (b?.step === 'asked') return { state: 'asked', names: b.names };
    if (b?.step === 'asking' || b?.step === 'coming')
      return { state: 'waiting', coming: b.step === 'coming', ...(this.comes(b) ? { later: true as const } : {}) };
    const [move] = this.deps.duel()?.moves() ?? [];
    return move ? { state: 'move', pokemon: move.name, move: move.move, knows: move.knows } : null;
  }

  /** El aviso de la pareja que espera a este ante un miembro de la Liga (ADR 0057), y si puede unirse ya desde donde está. */
  awaits(): { names: string[]; join: boolean } | null {
    const w = this.awaited;
    return w && { names: w.challenge.names, join: this.canJoinNow() };
  }

  /** Si la pareja aún tiene por delante el contrario que reta a este: entonces se la espera sin límite (ADR 0057). */
  private comes(b: Battle): boolean {
    return b.step === 'asking' && b.seat !== undefined && this.them?.ahead?.includes(b.seat) === true;
  }

  /** Con la partida reservada para un reto (desde que se acepta hasta que se restaura), no. */
  private canJoinNow(): boolean {
    const duel = this.deps.duel();
    return this.battle === null && duel !== null && duel.phase() === 'idle' && duel.available() === true && !this.deps.reserved?.();
  }

  /** En cada fotograma: hace avanzar el combate del juego y todo lo que depende de él. */
  frame(): void {
    const duel = this.deps.duel();
    if (!duel) return;
    // Antes de mirar el combate que espera: `fightAlone` aplica los últimos recibidos. El de un reto reservado, como en el juego.
    const reserved = this.deps.reserved?.() === true;
    duel.soloSettings?.(reserved ? null : (this.deps.solo?.() ?? null));
    if (reserved) {
      // Avisa a la pareja y suelta incluso un encuentro retenido entre dos fotogramas.
      const partner = this.deps.partner();
      if (partner && this.told !== partner.id + ':reserved') {
        this.told = partner.id + ':reserved';
        this.deps.send(partner.id, { v: BATTLE_VERSION, t: 'ready', able: false, battle: null });
      }
      duel.expect(false, false);
      if (duel.challenge()) duel.fightAlone();
      duel.exchange([]);
      return this.notify(); // «Unirme desde aquí» deja de poderse
    }
    this.meet(duel);
    this.wait();
    this.start(duel);
    this.expire(duel);
    this.fight(duel);
    this.notify();
  }

  // ---- La pareja

  /** Quién es la pareja ahora, si puede luchar, y decirle lo mismo de este lado. */
  private meet(duel: DuoBattle): void {
    const partner = this.deps.partner();
    const now = this.now();
    if (now - this.able.at >= ABLE_EVERY_MS) {
      const ok = duel.available();
      // Estar en otro combate es pasajero: no hace falta contarlo.
      // Sin poder mirar la partida (leída a medias, por ejemplo), lo que le queda por delante es lo último que se supo.
      this.able =
        ok === true ? { at: now, yes: duel.phase() !== 'busy', ahead: this.aheadOf(duel) } : { at: now, yes: false, why: ok.reason, ahead: this.able.ahead };
    }
    if (!partner) {
      this.them = null;
      this.told = '';
    } else {
      const wild = this.able.yes && this.deps.joinWild?.get() !== false && duel.wildReady?.() === true;
      const ahead = this.able.ahead.length > 0 ? { ahead: this.able.ahead } : {};
      const mine: BattleMsg = {
        v: BATTLE_VERSION,
        t: 'ready',
        able: this.able.yes,
        battle: this.battle?.id ?? null,
        ...(this.able.why ? { why: this.able.why, lang: this.deps.locale } : {}),
        ...(wild ? { wild: true as const } : {}),
        ...ahead,
      };
      const told = partner.id + JSON.stringify(mine);
      if (told !== this.told) {
        const back = !this.told.startsWith(partner.id);
        this.told = told;
        this.deps.send(partner.id, mine);
        if (back) this.battle?.pipe?.resend(); // ha vuelto tras un corte, con otro id
      }
    }
    const ok = partner !== null && this.them?.able === true && this.them.battle === null && this.battle === null;
    // La pareja espera ante un miembro de la Liga (ADR 0057): si a este lo reta el mismo, su combate tiene que esperar para
    // entrar a su lado. Con su invitación delante (`asked`), o sin ella si ya se rechazó por estar ocupado.
    const seat = this.theirSeat;
    const theyWait =
      partner !== null &&
      this.them?.able === true &&
      seat !== null &&
      this.them.battle === seat.id &&
      duel.fightBeside !== undefined &&
      (this.battle === null || this.battle.id === seat.id);
    duel.expect(ok || theyWait, ok && this.them?.wild === true && this.deps.near?.() === true);
  }

  /** Lo que le queda por delante a este juego: solo cuenta si sabe entrar a su lado (`fightBeside`). */
  private aheadOf(duel: DuoBattle): string[] {
    return duel.fightBeside ? (duel.ahead?.() ?? []) : [];
  }

  /**
   * La pareja espera a este ante un contrario que tenía por delante. Si ya no espera (ha vuelto con otro id, o su `ready` dice
   * que ya no está en ese combate, aunque su `over` se perdiera en un corte), el aviso desaparece. Si este ya no lo tiene por
   * delante en dos lecturas seguidas (ha salido de la Liga), pasa a ser la invitación de siempre, con su minuto, o un «no» si
   * ahora no puede.
   */
  private wait(): void {
    const w = this.awaited;
    if (!w) return;
    const partner = this.deps.partner();
    if (partner?.id !== w.from.id) return void (this.awaited = null);
    // Su `ready` con el combate puede llegar después de la invitación: hasta verlo, no se sabe si ha dejado de esperar.
    if (this.them?.id === partner.id && this.them.battle === w.id) w.seen = true;
    else if (w.seen) return void (this.awaited = null);
    if (this.able.ahead.includes(w.challenge.seat!)) w.missing = 0;
    else if (this.able.at !== w.at) w.missing++;
    w.at = this.able.at;
    if (w.missing < 2) return;
    this.awaited = null;
    if (!this.canJoinNow()) return this.toPartner({ v: BATTLE_VERSION, t: 'answer', battle: w.id, yes: false });
    this.begin(w.id, 1, 'asked', w.challenge, partner.name);
    if (this.deps.always.get()) this.answer(true, true);
  }

  private start(duel: DuoBattle): void {
    const challenge = duel.challenge();
    // Este llega ante el contrario ante el que la pareja le esperaba: decide como si la invitación acabara de llegar.
    const w = this.awaited;
    if (challenge && w && !this.battle && this.shared(duel, challenge, w.challenge)) {
      this.awaited = null;
      this.begin(w.id, 1, 'asked', w.challenge, w.from.name);
    }
    const asked = this.battle?.step === 'asked' ? this.battle : null;
    /** La invitación de la pareja que se deja sin contestar porque decide este: si al final pelea a solas, se le dice que no. */
    let unanswered: string | null = null;
    if (challenge && asked) {
      // Os han retado a los dos a la vez. Ante el mismo contrario de la Liga, un solo combate (ADR 0057): la pareja llegó
      // primero, así que decide su juego, salvo que ella ya haya ganado la Liga y este no.
      if (!this.shared(duel, challenge, asked)) this.answer(false, false);
      else if (asked.cleared && !challenge.cleared) {
        this.battle = null; // decide este: su invitación llega y la pareja entra
        unanswered = asked.id;
      } else return this.beside(duel, asked);
    }
    if (!challenge || this.battle) return;
    const partner = this.deps.partner();
    const theyWait = this.them?.battle != null && this.them.battle === this.theirSeat?.id && this.shared(duel, challenge, this.theirSeat);
    // La pareja aún tiene por delante este contrario (ADR 0057): se la invita aunque ahora esté en otro combate, y se la espera.
    const them = this.them;
    const theyCome = challenge.seat !== undefined && them?.ahead?.includes(challenge.seat) === true && !them.why;
    if (!partner || !them || !(them.able || theyCome) || (them.battle !== null && !theyWait && !theyCome) || (challenge.wild && !them.wild)) {
      if (unanswered) this.toPartner({ v: BATTLE_VERSION, t: 'answer', battle: unanswered, yes: false });
      return duel.fightAlone();
    }
    const id = Array.from({ length: 12 }, () => Math.floor(Math.random() * 36).toString(36)).join('');
    this.begin(id, 0, 'asking', challenge, partner.name);
    if (challenge.wild) this.battle!.until = this.now() + WILD_ANSWER_MS;
    const scene = challenge.scene === undefined ? {} : { scene: challenge.scene };
    const wild = challenge.wild ? { wild: challenge.wild } : {};
    const intro = challenge.intro && !challenge.wild ? { intro: challenge.intro } : {};
    const seat = challenge.seat === undefined ? {} : { seat: challenge.seat, ...(challenge.cleared ? { cleared: true as const } : {}) };
    this.deps.send(partner.id, {
      v: BATTLE_VERSION,
      t: 'invite',
      battle: id,
      trainers: challenge.trainers,
      names: challenge.names,
      ...scene,
      ...wild,
      ...intro,
      ...seat,
    });
  }

  private begin(id: string, side: 0 | 1, step: Step, { trainers, names, scene, wild, intro, seat, cleared }: DuoChallenge, partnerName: string): void {
    const shared = seat === undefined ? {} : { seat, ...(cleared ? { cleared } : {}) };
    this.battle = {
      id,
      side,
      step,
      until: this.now() + INVITE_MS,
      trainers,
      names,
      ...(scene === undefined ? {} : { scene }),
      ...(wild ? { wild } : {}),
      ...(intro ? { intro } : {}),
      ...shared,
      partnerName,
      pipe: null,
      inbox: [],
      lostAt: null,
      alone: false,
    };
  }

  /** Si el combate que espera aquí y el de la pareja son ante el mismo contrario, y este juego sabe ser su compañero. */
  private shared(duel: DuoBattle, challenge: DuoChallenge, theirs: { seat?: string }): boolean {
    return challenge.seat !== undefined && challenge.seat === theirs.seat && duel.fightBeside !== undefined;
  }

  /** Este juego entra, sin preguntar, como compañero en el combate de la pareja ante el mismo contrario (ADR 0057). */
  private beside(duel: DuoBattle, b: Battle): void {
    this.toPartner({ v: BATTLE_VERSION, t: 'answer', battle: b.id, yes: true });
    b.step = 'joining';
    b.beside = true;
    b.until = this.now() + INVITE_MS;
    duel.fightBeside!(this.challengeOf(b));
    this.notify();
  }

  private challengeOf = (b: Battle): DuoChallenge => ({
    trainers: b.trainers,
    names: b.names,
    ...(b.scene === undefined ? {} : { scene: b.scene }),
    ...(b.wild ? { wild: b.wild } : {}),
    ...(b.intro ? { intro: b.intro } : {}),
    ...(b.seat === undefined ? {} : { seat: b.seat, ...(b.cleared ? { cleared: b.cleared } : {}) }),
  });

  receive(from: string, raw: unknown): void {
    const msg = parseBattleMsg(raw);
    const partner = this.deps.partner();
    const duel = this.deps.duel();
    if (!msg || !duel || partner?.id !== from) return;
    if (msg.t === 'ready') {
      // Lo primero que se le mandó pudo llegarle antes de que nos tuviera por pareja: se repite, con lo que falte del combate.
      if (this.them?.id !== from) {
        this.told = '';
        this.battle?.pipe?.resend();
      }
      this.them = {
        id: from,
        able: msg.able,
        battle: msg.battle,
        ...(msg.why ? { why: msg.why } : {}),
        ...(msg.lang ? { lang: msg.lang } : {}),
        ...(msg.wild ? { wild: true as const } : {}),
        ...(msg.ahead ? { ahead: msg.ahead } : {}),
      };
      // Está en la sala, pero ya no en este combate: ha cerrado la app o ha cargado otra partida.
      const b = this.battle;
      if (b && (b.step === 'fighting' || b.step === 'closing') && msg.battle !== b.id) this.lost(duel);
      return;
    }
    if (msg.t === 'invite' && this.deps.reserved?.()) {
      if (this.refused !== msg.battle) this.deps.send(from, { v: BATTLE_VERSION, t: 'answer', battle: msg.battle, yes: false });
      this.refused = msg.battle;
      return;
    }
    if (msg.t === 'invite') {
      const seat = msg.seat === undefined ? {} : { seat: msg.seat, ...(msg.cleared ? { cleared: true } : {}) };
      return this.invited(
        duel,
        msg.battle,
        {
          trainers: msg.trainers,
          names: msg.names,
          ...(msg.scene === undefined ? {} : { scene: msg.scene }),
          ...(msg.wild ? { wild: msg.wild } : {}),
          ...(msg.intro ? { intro: msg.intro } : {}),
          ...seat,
        },
        partner,
      );
    }
    if (msg.t === 'over' && this.awaited?.id === msg.battle) {
      this.awaited = null;
      return this.notify();
    }
    const b = this.battle;
    if (!b || b.id !== msg.battle) return;
    if (msg.t === 'over') this.lost(duel);
    else if (msg.t === 'answer' && b.step === 'asking') {
      if (msg.yes) {
        b.step = 'coming';
        // Con unos salvajes, el plazo corto era para contestar: ya dentro, se le espera lo normal a que se prepare.
        if (b.wild) b.until = this.now() + INVITE_MS;
      } else this.alone();
    } else if (msg.t === 'here' && b.step === 'coming') {
      b.pipe = this.pipeFor(b);
      b.step = 'fighting';
      duel.fightTogether(duel.fighterLevel ? this.deps.settings() : undefined, msg.level);
    } else if (msg.t === 'data' && b.pipe && !b.alone) this.arrived(b, b.pipe.receive(msg));
    this.notify();
  }

  private invited(duel: DuoBattle, id: string, challenge: DuoChallenge, partner: { id: string; name: string }): void {
    const mine = this.battle;
    this.theirSeat = challenge.seat === undefined ? null : { id, seat: challenge.seat };
    // Los dos esperan ante el mismo contrario de la Liga (ADR 0057). Si la pareja invita, o ella llegó después y decide su
    // juego porque este ya ha ganado la Liga, o las dos invitaciones se han cruzado: entonces, si no decide eso, vale la de
    // número menor. Si decide este, la suya se deja sin contestar: la pareja hace lo mismo con esta y entra.
    if (mine?.side === 0 && mine.step === 'asking' && this.shared(duel, { trainers: [], names: [], seat: mine.seat }, challenge)) {
      const theyDecide = Boolean(challenge.cleared) !== Boolean(mine.cleared) ? !challenge.cleared : id < mine.id;
      if (!theyDecide) return;
      this.battle = null;
      this.begin(id, 1, 'asked', challenge, partner.name);
      return this.beside(duel, this.battle!);
    }
    // A este lo acaban de retar ante el mismo contrario y aún no ha invitado: la pareja llegó primero, y lo que haga cada uno
    // lo decide `start` en este mismo fotograma.
    const waiting = duel.phase() === 'challenged' ? duel.challenge() : null;
    if (!mine && waiting && this.shared(duel, waiting, challenge)) return this.begin(id, 1, 'asked', challenge, partner.name);
    // Este aún tiene por delante a ese contrario: la pareja le espera, sin preguntar ni «Unirme siempre», que desde dentro de
    // la Liga le haría perder su intento si pierden.
    const ahead = this.aheadOf(duel);
    if (challenge.seat !== undefined && ahead.includes(challenge.seat) && duel.available() === true) {
      this.able = { ...this.able, ahead };
      this.awaited = { id, challenge, from: partner, seen: false, missing: 0, at: this.able.at };
      return this.notify();
    }
    // Unos salvajes a la vez en los dos juegos (ADR 0050): vale el de número menor; el otro anula los suyos y entra.
    const dropped = challenge.wild && mine?.wild && mine.side === 0 && mine.step === 'asking' && id < mine.id && duel.drop !== undefined;
    if (dropped) {
      duel.drop!();
      this.battle = null;
    }
    // Recién anulados, el juego aún no está libre (lo estará en el siguiente fotograma), pero se sabía que podía: no se
    // vuelve a mirar. `join` espera a que el mapa quede libre.
    const wildOff = challenge.wild && !dropped && !(this.deps.joinWild?.get() !== false && duel.wildReady?.() === true);
    if (this.battle || duel.phase() !== 'idle' || duel.available() !== true || wildOff) {
      if (this.refused !== id) this.deps.send(partner.id, { v: BATTLE_VERSION, t: 'answer', battle: id, yes: false });
      this.refused = id;
      return;
    }
    this.begin(id, 1, 'asked', challenge, partner.name);
    if (challenge.wild) this.answer(true, false);
    else if (this.deps.always.get()) this.answer(true, true);
    this.notify();
  }

  // ---- Lo que decide el jugador

  answer(yes: boolean, always: boolean): void {
    const b = this.battle;
    if (b?.step !== 'asked') return;
    if (yes && always) this.deps.always.set(true);
    this.toPartner({ v: BATTLE_VERSION, t: 'answer', battle: b.id, yes });
    if (yes) {
      b.step = 'joining';
      b.until = this.now() + INVITE_MS;
      this.deps.duel()?.join(this.challengeOf(b));
    } else this.battle = null;
    this.notify();
  }

  /** «Unirme desde aquí»: al combate de la pareja que espera, desde el mapa, sin que avance la Liga de este (ADR 0032). */
  joinNow(): void {
    const w = this.awaited;
    const partner = this.deps.partner();
    if (!w || !partner || !this.canJoinNow()) return;
    this.awaited = null;
    this.begin(w.id, 1, 'asked', w.challenge, partner.name);
    this.answer(true, false);
  }

  /** No esperar más a la pareja. */
  alone(): void {
    const b = this.battle;
    if (b?.step !== 'asking' && b?.step !== 'coming') return;
    this.toPartner({ v: BATTLE_VERSION, t: 'over', battle: b.id });
    this.battle = null;
    this.deps.duel()?.fightAlone();
    this.notify();
  }

  learn(instead: number | null): void {
    const duel = this.deps.duel();
    const [move] = duel?.moves() ?? [];
    if (move) duel!.learn(move.pid, move.move, instead);
    this.notify();
  }

  // ---- El combate

  private expire(duel: DuoBattle): void {
    const b = this.battle;
    if (!b) return;
    const here = this.deps.partner() !== null;
    if (b.step === 'asking' || b.step === 'coming') {
      // Mientras la pareja venga por la Liga, el plazo no corre; si deja de venir, le queda el minuto entero.
      if (here && this.comes(b)) b.until = this.now() + INVITE_MS;
      if (!here || this.now() > b.until || duel.phase() !== 'challenged') this.alone();
    } else if (b.step === 'asked') {
      if (!here) this.battle = null;
      else if (this.now() > b.until) this.answer(false, false);
    } else if (b.step === 'joining') {
      if (duel.phase() === 'fighting') {
        b.pipe = this.pipeFor(b);
        b.step = 'fighting';
        const level = duel.fighterLevel?.();
        this.toPartner({ v: BATTLE_VERSION, t: 'here', battle: b.id, ...(level ? { level } : {}) });
      } else if (!here || duel.phase() === 'idle') {
        duel.cancel();
        duel.outcome();
        this.toPartner({ v: BATTLE_VERSION, t: 'over', battle: b.id });
        this.battle = null;
      }
    } else {
      if (here) b.lostAt = null;
      else b.lostAt ??= this.now();
      if (b.lostAt !== null && this.now() - b.lostAt >= LOST_MS) this.lost(duel);
    }
  }

  /** El otro no va a volver a este combate. */
  private lost(duel: DuoBattle): void {
    const b = this.battle;
    if (!b || b.alone) return;
    if (b.step === 'asked') this.battle = null;
    else if (b.step === 'closing') this.battle = null;
    else if (b.step === 'joining') {
      duel.cancel();
      this.battle = null;
    } else if (b.step === 'fighting') {
      b.alone = true;
      this.toPartner({ v: BATTLE_VERSION, t: 'over', battle: b.id }); // por si aún está y es el juego el que lo ha dejado
      // Lo que ya estaba en la fila va primero. Lo que el juego mande ahora lo guarda el motor: ya no sale.
      duel.exchange(b.inbox.splice(0));
      duel.partnerGone();
      // Tiene el combate en su propio juego el retado, y el compañero que luchaba desde el suyo (ADR 0057).
      const own = b.side === 0 || b.beside;
      const { leftGamePlays, leftAlone, leftVoid } = this.t;
      this.deps.tell(b.side === 0 && duel.alone() ? leftGamePlays(b.partnerName) : own ? leftAlone(b.partnerName, b.names) : leftVoid(b.partnerName));
    } else this.alone();
    this.notify();
  }

  private pipeFor = (b: Battle) => new Pipe((m) => this.toPartner({ v: BATTLE_VERSION, t: 'data', battle: b.id, ...m }), this.now);

  private fight(duel: DuoBattle): void {
    const b = this.battle;
    const out = duel.exchange(b ? b.inbox.splice(0) : []);
    // El juego lo ha dado por ido: algo de lo suyo no cuadraba.
    if (b?.step === 'fighting' && !b.alone && duel.alone()) this.lost(duel);
    if (b?.pipe && !b.alone) {
      if (!b.pipe.push(out)) this.lost(duel);
      else {
        if (b.side === 0) b.inbox.push(...out);
        b.pipe.flush();
      }
    }
    const outcome = duel.outcome();
    if (!b || !outcome) return;
    const news = newsOf(this.t, outcome);
    if (news) this.deps.tell(news);
    if (outcome.result === 'void') this.toPartner({ v: BATTLE_VERSION, t: 'over', battle: b.id });
    // Al compañero aún le faltan los últimos paquetes del retado.
    if (b.side === 0 && !b.alone && outcome.result !== 'void') b.step = 'closing';
    else this.battle = null;
  }

  /** Llegan paquetes: al retado, los del compañero, que pone en la fila de los dos; al compañero, la fila entera. */
  private arrived(b: Battle, packets: DuoPacket[]): void {
    if (b.side === 0) {
      const theirs = packets.filter((p) => p.from === 1);
      b.pipe!.push(theirs);
      b.inbox.push(...theirs);
    } else b.inbox.push(...packets);
  }

  private toPartner(msg: BattleMsg): void {
    const partner = this.deps.partner();
    if (partner) this.deps.send(partner.id, msg);
  }

  /** Avisa solo si ha cambiado lo que se enseña. */
  private notify(): void {
    const shown = JSON.stringify([this.panel(), this.awaits()]);
    if (shown === this.shown) return;
    this.shown = shown;
    for (const cb of this.listeners) cb();
  }
}
