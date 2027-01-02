// Un combate en pareja en Esmeralda (ADR 0038): retiene el combate de un entrenador, mete al compañero en él y, al acabar, le devuelve a
// cada juego su equipo, con lo suyo ganado. Lo que pasa dentro del juego lo explica `program.ts`; aquí están los pasos, en guiones
// (generadores) que avanzan un poco en cada fotograma.
//
// El combate lo lleva entero el juego del retado. El del compañero recibe los equipos ya hechos y repite en su pantalla lo que aquel
// ordena: lo único que decide es lo que elige su jugador. Cada uno lucha con sus tres primeros que puedan, así que los dos equipos caben
// en el del jugador: los tres primeros huecos, del retado, y los demás, del compañero.
import { MemoryView, type Unavailable, unavailable } from '@ss-link/core';
import {
  decodePartyPk3,
  decodeText3,
  type DuoBattle,
  type DuoChallenge,
  type DuoMove,
  type DuoOutcome,
  type DuoPacket,
  type DuoPhase,
  type DuoSettings,
  editPk3,
  type PartyMon3,
  PK3,
  PK3_PARTY_SIZE,
  spareFor,
} from '@ss-link/family-pokemon';
import { cartridge, program as layout } from '../game';
import type { GameCode } from '../overworld/code';
import { readField } from '../overworld/field';
import { install, Loans } from '../patch';
import { type Game, inBlock, inBattle, PARTY_SIZE, started, u32, view } from '../readers';
import { extrasFor, isBoss } from './difficulty';
import { type Fallen, type Fighter, gainsOf, readFallen } from './gains';
import { aheadOf, CLEARED, seatOf } from './league';
import {
  buildDuo,
  CODE_AT,
  DATA_AT,
  DATA_SIZE,
  type DuoProgram,
  type DuringOptions,
  FLAG,
  IN,
  KIND,
  LINKED,
  OUT,
  PRINTS,
  RAM,
  SPEECH,
  tablesAt,
  type Word,
  wordAt,
  words,
} from './program';
import { expAt, learnedBy, readTrainers, readYield, type Trainers } from './trainers';
import {
  answerPacket,
  callNote,
  EACH,
  END_OF_TEXT,
  endPacket,
  flagsFor,
  type Hello,
  helloPacket,
  isEmptySlot,
  isSafe,
  NAME_SIZE,
  type Note,
  orderPackets,
  OUTCOME,
  PACKET,
  readEnd,
  readHello,
  readNotes,
  readSpeech,
  readTeams,
  settleNotes,
  speechPacket,
  TEAM,
  type Teams,
  teamsPacket,
} from './wire';

/** Cuánto espera el compañero a que su mapa quede libre. */
const JOIN_MS = 60_000;
/** Cuánto puede tardar el juego en hacer algo que se le pide, y cuánto el otro en contestar antes de empezar. */
const CALL_MS = 10_000;
const HELLO_MS = 30_000;
/** Cada cuánto se mira si queda alguien que pueda luchar: descifrar el equipo cuesta. */
const CHECK_MS = 1000;
/** Lo que el juego espera sin que se renueve, en fotogramas: un checkpoint o un parón de la app no tienen que soltarlo. */
const PATIENCE = 1800;
/** Detrás del código, lo que hay que devolver al acabar. */
const LOANS_AT = CODE_AT + 0x1000;

const ROM = 0x0800_0000;
const PARTY_BYTES = PARTY_SIZE * PK3_PARTY_SIZE;
/** Los dos clases de combate que se retienen: el de un entrenador y el que se pelea junto a Máximo, que tapa la pantalla al estilo Magma. */
const HELD = { trainer: 1, beside: 2 };
const MAGMA = 18;
/** Las entradas que tiene el juego. */
const TRANSITIONS = 42;
const TASK = { size: 0x28, count: 16, active: 4, transition: 0x0a };
/** El número del compañero en el juego: con el de Máximo, el juego lo dibuja de espaldas, como al jugador. */
const PARTNER_ID = 0xc03;
const AVATAR = { step: 3, midway: 1 };
/** En la cabecera del mapa y en la memoria: lo que decide el fondo. */
const SCENE = { environment: 0x0202_2ff0, map: 0x1b };
/** El dinero, en el primer bloque y con la clave del segundo. */
const MONEY = { at: 0x490, most: 999_999 };
/** Lo que hace el combate de ahora: intentar acabar. */
const TRY_FINISH = 11;
/** Al salir uno del rival, qué orden es y dónde dice su hueco. */
const SWITCH_IN = { order: 5, slot: 1 };
const SEEN = 2;
const EMERALD = 3;
/** Los de más de un jefe: con IV medios y un PID suyo, y el dueño al azar, de modo que no sea variocolor. */
const EXTRA = { iv: 15, pid: 0x4000_0000, anyOwner: 2 };
const MAX_LEVEL = 100;
const MOVES = 4;

export interface DuelDeps {
  /** Por donde se pide al juego que empiece el combate del compañero. */
  code: GameCode;
  /** El reparto (ADR 0044) y el tope (ADR 0056) de este jugador. */
  asked(): { percent: number; cap: number | null };
  now?: () => number;
}

type Script = Generator<void, void>;
class GaveUp extends Error {}

/** Un equipo entero: sus seis huecos y cuántos hay. */
interface Team {
  raw: Uint8Array;
  count: number;
  /** Los que dice el juego que hay, si los de detrás no son de esta partida. */
  whole?: number;
}
const slotOf = (raw: Uint8Array, i: number) => raw.subarray(i * PK3_PARTY_SIZE, (i + 1) * PK3_PARTY_SIZE);
const u32At = (raw: Uint8Array, at: number) => new DataView(raw.buffer, raw.byteOffset, raw.byteLength).getUint32(at, true);
/** Quién es: su PID y su dueño. */
const sameMon = (a: Uint8Array, b: Uint8Array) =>
  !isEmptySlot(a) && u32At(a, PK3.pid) === u32At(b, PK3.pid) && u32At(a, PK3.trainerId) === u32At(b, PK3.trainerId);
const canFight = (raw: Uint8Array): boolean => {
  const mon = decodePartyPk3(raw);
  return mon !== null && !mon.egg && mon.hp > 0;
};

export class Duel implements DuoBattle {
  private readonly now: () => number;
  private readonly loans: Loans;
  private trainers: Trainers | null = null;
  /** Null si el programa no es el que conocemos. */
  private program: DuoProgram | null | undefined;
  /** El código está puesto en este fotograma. */
  private installed = false;
  private partner = false;
  private solo: DuoSettings | null = null;
  private checked = { at: -Infinity, able: false };

  /** `solo`: el rival crece antes de pelear a solas. */
  private state: DuoPhase | 'solo' = 'idle';
  private current: DuoChallenge | null = null;
  private script: Script | null = null;
  private side: 0 | 1 = 0;
  private outbox: DuoPacket[] = [];
  private inbox: {
    hello: Hello | null;
    teams: Teams | null;
    speech: Uint8Array[];
    ready: boolean;
    end: { won: boolean; prize: number } | null;
    notes: Uint8Array[];
    answers: Uint8Array[];
  } = Duel.empty();
  /** Cada juego manda lo suyo al otro: se está luchando. */
  private linked = false;
  private fallen: Fallen[] = [];
  /** El equipo de esta partida mientras el juego tiene en su sitio el de los dos. */
  private own: Team | null = null;
  /** El combate ya se ha decidido: que el otro se vaya no cambia nada. */
  private settled = false;
  /** Se pelea en el sitio de Máximo: el juego ya ha apartado el equipo y solo ha dejado a los tres elegidos, con los de Máximo detrás. */
  private beside = false;
  /** El momento de antes del combate: si alguien se va, se vuelve a él. */
  private wayBack: { back(): boolean } | null = null;
  private lost = false;
  private ended: DuoOutcome | null = null;
  private readonly toLearn: DuoMove[] = [];
  /** Los que el jugador ya ha dicho que aprendan, hasta que el mapa quede libre. */
  private readonly taught: { pid: number; move: number; instead: number }[] = [];

  constructor(
    private readonly game: Game,
    private readonly deps: DuelDeps,
  ) {
    this.now = deps.now ?? (() => Date.now());
    this.loans = new Loans(game, LOANS_AT);
  }

  private static empty(): Duel['inbox'] {
    return { hello: null, teams: null, speech: [], ready: false, end: null, notes: [], answers: [] };
  }

  // ---- Lo que ve la aplicación

  available(): true | Unavailable {
    const { texts } = this.game;
    if (this.program === null) return unavailable(texts.noDuo);
    const team = started(this.game) ? this.team() : null;
    if (!team?.count) return unavailable(texts.notStarted);
    return this.fighters(team).length > 0 || unavailable(texts.noneAble);
  }

  expect(partner: boolean): void {
    this.partner = partner;
  }

  soloSettings(settings: DuoSettings | null): void {
    this.solo = settings;
  }

  /** Si los ajustes a solas cambian algo: solo entonces se retienen los combates sin pareja. */
  private soloActive = (): boolean => this.solo !== null && (this.solo.difficulty !== 'Normal' || this.solo.bosses !== null || this.solo.trainers !== null);

  /** El nivel más alto de los tres que lucharían. */
  fighterLevel(): number | undefined {
    const team = this.team();
    return team ? this.highest(this.fighters(team).map((i) => slotOf(team.raw, i))) : undefined;
  }
  private highest = (mons: readonly Uint8Array[]): number | undefined =>
    Math.max(0, ...mons.map((raw) => decodePartyPk3(raw)).map((mon) => (mon && !mon.egg ? mon.level : 0))) || undefined;

  phase = (): DuoPhase => (this.state === 'solo' ? 'fighting' : this.state === 'idle' && inBattle(this.game) ? 'busy' : this.state);
  challenge = (): DuoChallenge | null => (this.state === 'challenged' ? this.current : null);
  /** Aquí nadie sigue sin el otro: se vuelve a antes del combate. */
  alone = (): boolean => false;
  moves = (): readonly DuoMove[] => this.toLearn;

  learn(pid: number, move: number, instead: number | null): void {
    const i = this.toLearn.findIndex((m) => m.pid === pid && m.move === move);
    if (i < 0) return;
    this.toLearn.splice(i, 1);
    if (instead === null || instead < 0 || instead >= MOVES) return;
    this.taught.push({ pid, move, instead });
    for (const other of this.toLearn) if (other.pid === pid) other.knows = other.knows.with(instead, move);
  }

  outcome(): DuoOutcome | null {
    const out = this.ended;
    this.ended = null;
    return out;
  }

  /** Mientras el juego tiene el equipo de los dos: el de esta partida, con los suyos al día, y desde qué hueco luchan. */
  sharing(): { team: MemoryView; count: number; side: 0 | 1 } | null {
    // Mientras se prepara, el combate ya es con compañero, pero el equipo aún es el de siempre.
    const preparing = (this.state === 'joining' || this.state === 'fighting') && !this.settled;
    const own = this.own ?? (preparing ? this.team() : null);
    if (!own) return null;
    const { party } = this.game.version;
    const raw = this.updated(own);
    return { team: new MemoryView({ name: 'equipo', base: party, size: raw.length }, raw), count: own.count, side: this.side };
  }

  fightAlone(): void {
    if (this.state !== 'challenged') return;
    this.reset();
    this.letGo();
  }

  /** El combate retenido se pelea a solas: con los ajustes, si cambian algo. Con Máximo, como en el juego. */
  private letGo(): void {
    if (!this.held()) return;
    if (!this.soloActive() || this.word('held') !== HELD.trainer || !this.usual()) return this.set({ release: 1 });
    this.state = 'solo';
    this.script = this.asAlone(this.solo!);
  }

  fightTogether(settings?: DuoSettings, partnerLevel?: number): void {
    if (this.state === 'challenged' && this.held()) this.begin('fighting', 0, this.asChallenged(settings, partnerLevel));
  }

  /** Los dos ante el mismo miembro de la Liga (ADR 0057): decide el juego de la pareja, y este lucha desde su propio combate. */
  fightBeside(lead: DuoChallenge): void {
    if (this.state !== 'challenged' || !this.held() || !this.canLoad(lead)) return;
    this.current = lead;
    this.begin('joining', 1, this.asBeside());
  }

  ahead(): string[] {
    const place = inBlock(this.game, this.game.version.saveBlock1, layout.place.at, layout.place.size);
    return place && started(this.game) ? aheadOf((place.getUint8(layout.place.group) << 8) | place.getUint8(layout.place.map), this.flag) : [];
  }

  join(challenge: DuoChallenge): void {
    if (this.state !== 'idle' || this.available() !== true || inBattle(this.game) || !this.canLoad(challenge)) return;
    this.current = challenge;
    this.begin('joining', 1, this.asPartner());
  }

  cancel(): void {
    if (this.state !== 'joining') return;
    this.script = null;
    this.giveUp();
  }

  partnerGone(): void {
    if (this.state === 'joining') return this.cancel();
    if (this.state !== 'fighting' || this.settled) return;
    this.script = null;
    this.giveUp();
  }

  exchange(received: readonly DuoPacket[]): DuoPacket[] {
    if (this.lost) this.giveUp();
    if ((this.state === 'fighting' || this.state === 'joining') && !this.settled) {
      if (received.every(isSafe)) this.receive(received);
      else this.partnerGone();
    }
    this.installed = this.keepAlive();
    if (!this.installed) return [];
    if (this.now() - this.checked.at >= CHECK_MS) this.checked = { at: this.now(), able: this.available() === true };
    const waits = this.state === 'idle' ? (this.partner || this.soloActive()) && this.checked.able : this.state === 'challenged' || this.waiting;
    this.set({ armed: waits ? PATIENCE : 0 });
    // Un estado cargado mientras se esperaba a la pareja: el combate retenido ya no está, y el reto no vale.
    if (this.state === 'challenged' && !this.held()) this.reset();
    if (this.state === 'idle' && this.held() && !this.word('release')) this.hold();
    if (this.state === 'idle' && !this.script && this.taught.length > 0) this.script = this.teach(this.taught[0]);
    if (this.linked) this.carry();
    if (this.script) this.advance(this.script);
    return this.outbox.splice(0);
  }

  /** El combate sigue retenido mientras el otro se prepara. */
  private waiting = false;

  // ---- Los paquetes

  private receive(packets: readonly DuoPacket[]): void {
    const { inbox } = this;
    for (const { from, type, data } of packets) {
      if (from === this.side) continue;
      if (type === PACKET.hello) inbox.hello = readHello(data);
      else if (type === PACKET.teams) inbox.teams = readTeams(data);
      else if (type === PACKET.speech) inbox.speech = readSpeech(data);
      else if (type === PACKET.ready) inbox.ready = true;
      else if (type === PACKET.orders) for (const note of readNotes(data)!) this.follow(note);
      else if (type === PACKET.answer) inbox.answers.push(data);
      else inbox.end = readEnd(data);
    }
  }

  /** Una orden del juego del retado, para el del compañero, con lo que aquel hace sin ordenarlo. */
  private follow(note: Note): void {
    const { notes, teams } = this.inbox;
    const what = note.kind & ~KIND.alone;
    if (what === KIND.gains) this.fallen.push(readFallen(note.data));
    else if (what === KIND.won) notes.push(callNote(this.game.version.functions.battleWon));
    else {
      notes.push(note.raw);
      if (teams && note.battler & 1 && note.data[0] === SWITCH_IN.order) notes.push(...this.sees(slotOf(teams.foes, note.data[SWITCH_IN.slot])));
    }
  }

  /** Que su Pokédex apunte a ese rival. */
  private sees(raw: Uint8Array): Uint8Array[] {
    const mon = decodePartyPk3(raw);
    return mon ? [callNote(this.game.version.functions.markSeen, mon.species, SEEN, mon.pid)] : [];
  }

  /** Lo que va y viene entre el juego y la conexión. */
  private carry(): void {
    if (this.side === 0) {
      const used = this.u32(OUT.at);
      if (used > 0) {
        const notes = used <= OUT.size - OUT.head ? readNotes(this.read(OUT.at + OUT.head, used)) : null;
        if (!notes || this.word('lost')) return this.partnerGone(); // sin esa orden, los dos se esperarían para siempre
        for (const { kind, data } of notes) if ((kind & ~KIND.alone) === KIND.gains) this.fallen.push(readFallen(data));
        this.outbox.push(...orderPackets(settleNotes(notes)));
        this.write(OUT.at, words(0));
      }
      if (this.inbox.answers.length && !this.word('reply')) {
        const answer = this.inbox.answers.shift()!;
        this.set({ reply1: u32At(answer, 0), reply2: u32At(answer, 4), reply: 1 });
      }
      return;
    }
    if (this.word('answer')) {
      this.outbox.push(answerPacket(this.read(wordAt('answer1'), 8).slice()));
      this.set({ answer: 0 });
    }
    const { notes } = this.inbox;
    if (!notes.length || this.u32(IN.at)) return;
    let size = 0;
    while (notes.length && size + notes[0].length <= IN.size - IN.head) {
      this.write(IN.at + IN.head + size, notes[0]);
      size += notes.shift()!.length;
    }
    this.write(IN.at, words(size, 0));
  }

  // ---- El código dentro del juego

  /** Lo pone si hace falta. True si se puede usar. */
  private keepAlive(): boolean {
    if (this.program === null || !started(this.game)) return false;
    if (!this.partner && !this.soloActive() && this.state === 'idle' && !this.program) return false;
    if (!this.program) {
      const at = tablesAt(this.game.version);
      const tables = { partner: this.u32(at.partner), opponent: this.u32(at.opponent), script: this.u32(at.script) };
      const program = buildDuo(this.game.version, tables);
      const put = install(this.game, PRINTS, { address: CODE_AT, bytes: program.bytes }, program.always);
      if (put === null) return false; // aún no hay memoria: en el fotograma que viene
      this.program = put ? program : null;
      if (!put) return false;
      this.loans.back(); // una sesión que se cortó a mitad de un combate
      this.write(DATA_AT, new Uint8Array(DATA_SIZE));
    }
    this.trainers ??= readTrainers(this.game);
    return this.trainers !== null;
  }

  // ---- Los guiones

  private begin(state: 'joining' | 'fighting', side: 0 | 1, script: Script): void {
    this.state = state;
    this.side = side;
    this.inbox = Duel.empty();
    this.outbox = [];
    this.fallen = [];
    this.own = null;
    this.settled = this.linked = false;
    this.waiting = this.held();
    this.script = script;
    if (this.installed && !this.waiting) this.set({ armed: 0 }); // el juego avanza antes del siguiente `exchange`
  }

  private advance(script: Script): void {
    try {
      if (script.next().done && this.script === script) this.script = null;
    } catch (err) {
      if (!(err instanceof GaveUp)) throw err;
      this.script = null;
      this.giveUp();
    }
  }

  /**
   * Se vuelve al momento de antes: el compañero, a su mapa; el retado, a tener su combate retenido, y lo pelea a solas. Si aún no
   * se había llegado a ese momento, no hay nada que deshacer.
   */
  private giveUp(): void {
    if (this.wayBack && !this.wayBack.back()) {
      this.lost = true; // se vuelve a probar en el siguiente fotograma
      return;
    }
    this.lost = false;
    this.loans.back();
    this.finish('void');
    this.letGo();
  }

  /** Solo los entrenadores de la historia: los de la Torre Batalla y los demás sitios así pelean de otra forma. */
  private usual(): boolean {
    const flags = this.u32(this.game.version.battleFlags);
    return (flags & (layout.battle.otherTrainers | layout.battle.unreadable | layout.battle.safari)) === 0;
  }

  /** Un entrenador ha retado al jugador, y el combate espera. */
  private hold(): void {
    const beside = this.word('held') === HELD.beside;
    const flags = this.u32(this.game.version.battleFlags);
    const ids = new DataView(this.read(this.game.version.opponents, 4).slice().buffer);
    const trainers = [ids.getUint16(0, true), ...(flags & layout.battle.twoTrainers ? [ids.getUint16(2, true)] : [])];
    const seat = seatOf(trainers);
    const transition = beside ? MAGMA : this.transition();
    const challenge: DuoChallenge = {
      trainers,
      names: trainers.map((id) => this.nameOf(id)),
      ...(transition < TRANSITIONS ? { intro: { transition, music: 0 } } : {}),
      ...(seat && { seat, ...(this.flag(CLEARED) ? { cleared: true } : {}) }),
    };
    if (!this.usual() || !this.canLoad(challenge)) return this.set({ release: 1 });
    this.beside = beside;
    this.current = challenge;
    this.state = 'challenged';
  }

  /** La entrada que el juego ha elegido: la lleva la tarea que se retiene. */
  private transition(): number {
    const tasks = this.read(RAM.tasks, TASK.count * TASK.size);
    const hold = this.program!.labels.hold | 1;
    for (let at = 0; at < tasks.length; at += TASK.size) if (tasks[at + TASK.active] && u32At(tasks, at) === hold) return tasks[at + TASK.transition];
    return 0;
  }

  private nameOf(id: number): string {
    const { row, at, width } = cartridge.trainers;
    return decodeText3(this.read(u32(this.game, ROM + this.game.version.namedAt.trainers) + id * row + at, width)).trim();
  }

  /**
   * A solas, con los ajustes (ADR 0047): con los equipos ya hechos, el rival crece y sube de nivel, y sigue el combate del juego. Si algo
   * falla, su equipo vuelve a como estaba.
   */
  private *asAlone(settings: DuoSettings): Script {
    const mine = this.team();
    const level = mine ? this.highest(Array.from({ length: mine.count }, (_, i) => slotOf(mine.raw, i))) : undefined;
    const { trainers } = this.challenged();
    this.set({ stop: PATIENCE, release: 1 });
    try {
      yield* this.untilStopped();
      const before = this.read(RAM.foes, PARTY_BYTES).slice();
      try {
        yield* this.toughen(trainers, settings, level);
      } catch (err) {
        if (!(err instanceof GaveUp)) throw err;
        this.write(RAM.foes, before);
      }
    } catch (err) {
      if (!(err instanceof GaveUp)) throw err;
    }
    this.set({ stop: 0, func: 0 });
    this.reset();
  }

  /** Quiénes son los del combate retenido. */
  private challenged(): { trainers: number[] } {
    const ids = new DataView(this.read(this.game.version.opponents, 4).slice().buffer);
    const two = this.u32(this.game.version.battleFlags) & layout.battle.twoTrainers;
    return { trainers: [ids.getUint16(0, true), ...(two ? [ids.getUint16(2, true)] : [])] };
  }

  private *asChallenged(settings?: DuoSettings, partnerLevel?: number): Script {
    this.wayBack = this.game.memory.checkpoint();
    if (!this.wayBack) throw new GaveUp();
    // Primero saluda el compañero, cuando su pantalla ya se ha tapado: lo que le llega antes de unirse se pierde.
    const hello = yield* this.until(() => this.inbox.hello, JOIN_MS);
    if (!this.held()) throw new GaveUp(); // se ha cargado un estado de antes
    const { trainers } = this.current!;
    const single = trainers.length === 1;
    const mine = this.fighterLevel();
    this.outbox.push(helloPacket(0, this.hello()));
    this.prepare({ side: 0, single }, hello);
    this.waiting = false;
    this.set({ stop: PATIENCE, release: 1 });
    yield* this.untilStopped();

    if (single) yield* this.borrow(trainers[0], settings);
    if (settings) yield* this.toughen(trainers, settings, mine && partnerLevel ? Math.min(mine, partnerLevel) : undefined);
    const money = this.money();
    const ours = this.shareParty(hello.mons);
    const foes = this.read(RAM.foes, PARTY_BYTES).slice();
    this.outbox.push(speechPacket([0, 1].map((i) => this.speech(i))));
    const scene = this.read(this.game.version.mapHeader + SCENE.map, 1)[0];
    this.outbox.push(teamsPacket({ environment: this.read(SCENE.environment, 1)[0], scene, single, ours, foes }));
    yield* this.until(() => this.inbox.ready || null);
    this.linked = true;
    this.set({ keep: PATIENCE, record: 1, stop: 0 });

    yield* this.untilKept();
    const won = this.read(RAM.outcome, 1)[0] === OUTCOME.won;
    const prize = won ? Math.max(0, this.money() - money) : 0;
    this.outbox.push(endPacket(won, prize));
    yield* this.close(won, prize);
  }

  private *asPartner(): Script {
    const giveUpAt = this.now() + JOIN_MS;
    while (!this.free()) {
      if (this.now() > giveUpAt) throw new GaveUp();
      yield;
    }
    this.wayBack = this.game.memory.checkpoint();
    if (!this.wayBack) throw new GaveUp();
    yield* this.follows(() => {
      const { intro } = this.current!;
      const transition = intro && intro.transition < TRANSITIONS ? intro.transition : 0;
      return this.deps.code.start({ func: this.program!.labels.enter, args: [transition, 0] });
    });
  }

  /** El compañero que también esperaba ante ese miembro de la Liga: su propio combate, y su guion sigue con lo que pase. */
  private *asBeside(): Script {
    this.wayBack = this.game.memory.checkpoint();
    if (!this.wayBack) throw new GaveUp();
    yield* this.follows(() => {
      this.waiting = false;
      this.set({ release: 1 });
      return true;
    });
  }

  /** El mapa de este juego está libre, y nadie a mitad de un paso. */
  private free(): boolean {
    const field = readField(this.game);
    const stepping = this.read(this.game.version.avatar + AVATAR.step, 1)[0] === AVATAR.midway;
    return this.installed && this.deps.code.install() && field?.busy === false && !stepping && !this.deps.code.running();
  }

  /** El combate del retado, en el juego del compañero. */
  private *follows(start: () => boolean): Script {
    this.state = 'fighting';
    yield; // quien lleva los paquetes lo ve ahora, y prepara por dónde mandarlos
    const { trainers } = this.current!;
    const single = trainers.length === 1;
    this.prepare({ side: 1, single }, null);
    const ids = Uint16Array.of(trainers[0], trainers[1] ?? 0);
    this.write(this.game.version.opponents, new Uint8Array(ids.buffer));
    this.set({ curtain: 1, stop: PATIENCE });
    if (!start()) throw new GaveUp();
    this.outbox.push(helloPacket(1, this.hello()));
    const teams = yield* this.until(() => this.inbox.teams);
    if (teams.single !== single || !this.inbox.hello) throw new GaveUp();
    this.link(this.inbox.hello);
    // El fondo se dibuja al preparar el combate, así que hasta saberlo no se prepara.
    if (!this.loans.put(this.program!.during({ side: 1, single, scene: { environment: teams.environment, map: teams.scene } }))) throw new GaveUp();
    this.set({ curtain: 0 });
    yield* this.untilStopped();
    this.shareParty(null, teams.ours);
    this.write(RAM.foes, teams.foes);
    this.inbox.speech.forEach((text, i) => {
      this.write(SPEECH.at + i * SPEECH.size, text);
      this.write(RAM.speeches + i * 4, words(SPEECH.at + i * SPEECH.size));
    });
    this.inbox.notes.unshift(...[0, single ? 1 : EACH].flatMap((slot) => this.sees(slotOf(teams.foes, slot))));
    this.outbox.push({ from: 1, type: PACKET.ready, data: new Uint8Array() });
    this.linked = true;
    this.set({ keep: PATIENCE, stop: 0 });

    const { won, prize } = yield* this.until(
      () => this.inbox.end,
      Infinity,
      () => this.set({ keep: PATIENCE }),
    );
    yield* this.until(() => (this.inbox.notes.length === 0 && this.u32(IN.at) === 0 && this.u32(RAM.busy) === 0 ? true : null), HELLO_MS);
    this.write(RAM.action, Uint8Array.of(TRY_FINISH));
    this.write(RAM.outcome, Uint8Array.of(won ? OUTCOME.won : OUTCOME.lost));
    this.write(RAM.routine, words(this.game.version.functions.finishBattle | 1));
    yield* this.untilKept();
    if (prize) this.pay(prize);
    yield* this.close(won, prize);
  }

  /** Lo que tiene que haber en el juego antes de que empiece el combate. */
  private prepare(options: DuringOptions, other: Hello | null): void {
    const flags = flagsFor(options.single);
    this.write(DATA_AT, new Uint8Array(DATA_SIZE));
    this.set({
      side: options.side,
      single: options.single ? 1 : 0,
      plain: flags.plain,
      alone: flags.alone,
      cable: 2,
      nobody: 0xffff_ffff,
      nobody1: 0xffff_ffff,
      shown: flags.shownRest,
      shownIntro: flags.shownIntro,
      shownOurs: flags.shownOurs,
      shownRest: flags.shownRest,
    });
    this.write(OUT.at, words(0));
    this.write(IN.at, words(0, 0));
    this.write(this.game.version.battleFlags, words(flags.all));
    this.write(RAM.partner, new Uint8Array(Uint16Array.of(PARTNER_ID).buffer));
    if (other) this.link(other);
    if (!this.loans.put(this.program!.during(options))) throw new GaveUp();
  }

  /** La ficha de cada jugador, donde el juego busca la de los conectados por cable: de ahí salen el dibujo y el nombre del compañero. */
  private link(other: Hello): void {
    const mine = this.hello();
    const seats = this.side === 0 ? [mine, other] : [other, mine];
    const all = new Uint8Array(LINKED.size * 4);
    const dv = new DataView(all.buffer);
    for (let i = 0; i < 4; i++) {
      const at = i * LINKED.size;
      const who = seats[i] ?? seats[0];
      dv.setUint16(at + LINKED.version, EMERALD, true);
      all.set(who.name, at + LINKED.name);
      all[at + LINKED.gender] = who.girl ? 1 : 0;
      dv.setUint16(at + LINKED.id, [0, 2, 1, 3][i], true);
      dv.setUint16(at + LINKED.language, 2, true);
    }
    this.write(RAM.linked, all);
  }

  /** Lo que dice ese entrenador al perder, o nada si su guion no lo lleva. */
  private speech(i: number): Uint8Array {
    const at = this.u32(RAM.speeches + i * 4);
    const text = at ? view(this.game, at, SPEECH.size)?.raw : null;
    const end = text?.indexOf(END_OF_TEXT) ?? -1;
    return end < 0 ? Uint8Array.of(END_OF_TEXT) : text!.slice(0, end + 1);
  }

  private hello(): Hello {
    const { profile } = layout.story;
    const block = inBlock(this.game, this.game.version.saveBlock2, 0, profile.size);
    const team = this.team();
    if (!block || !team) throw new GaveUp();
    const name = new Uint8Array(block.buffer, block.byteOffset + profile.name, NAME_SIZE).slice();
    return { name, girl: block.getUint8(profile.gender) === 1, mons: this.fighters(team).map((i) => slotOf(team.raw, i).slice()) };
  }

  /** Pone el equipo de los dos en el sitio del de esta partida, que se guarda. Al retado le llegan los del compañero; a este, los dos. */
  private shareParty(others: readonly Uint8Array[] | null, both?: Uint8Array): Uint8Array {
    const own = this.team();
    if (!own) throw new GaveUp();
    this.own = { ...own, raw: own.raw.slice() };
    const all = both?.slice() ?? new Uint8Array(PARTY_BYTES);
    if (!both) this.fighters(own).forEach((i, k) => all.set(slotOf(own.raw, i), k * PK3_PARTY_SIZE));
    others?.forEach((mon, k) => all.set(mon, (EACH + k) * PK3_PARTY_SIZE));
    this.writeParty({ raw: all, count: TEAM });
    return all;
  }

  /** El combate ha acabado, con la pantalla en negro: cada juego recupera su equipo, con lo que les ha pasado a los suyos y lo que ganan. */
  private *close(won: boolean, prize: number): Script {
    this.settled = true; // desde aquí el combate cuenta, aunque el otro se vaya
    this.linked = false;
    const own = this.own!;
    const before = own.raw.slice();
    const party = this.updated(own);
    if (won) this.keepOneUp(party, own.count);
    this.own = null;
    this.writeParty({ ...own, raw: party });
    // Ya es el combate de siempre, sin nadie más: los tres últimos huecos vuelven a ser de esta partida.
    if (!this.beside) this.write(this.game.version.battleFlags, words(this.u32(this.game.version.battleFlags) & ~(FLAG.multi | FLAG.partner)));
    const exp = yield* this.share(before, own.count);
    this.loans.back();
    this.set({ keep: 0, record: 0, func: 0 });
    this.wayBack = null;
    yield; // que salga de la retención antes de mirar
    const limit = this.now() + CALL_MS;
    while (readField(this.game) === null && this.now() < limit) yield;
    this.finish(won ? 'won' : 'lost', prize, exp);
  }

  /** El equipo de esta partida, con los que luchan tal como los tiene ahora el juego. */
  private updated({ raw }: Team): Uint8Array {
    const live = this.read(this.game.version.party, PARTY_BYTES);
    const all = raw.slice();
    for (let i = 0; i < PARTY_SIZE; i++) {
      const mine = slotOf(all, i);
      const now = Array.from({ length: EACH }, (_, k) => slotOf(live, this.side * EACH + k)).find((mon) => sameMon(mine, mon));
      // El juego lo descifra un momento para mirarlo: entonces vale el de antes.
      if (now && decodePartyPk3(now)) mine.set(now);
    }
    return all;
  }

  /** Se puede ganar sin nadie en pie, si los tuyos han caído y tu pareja ha seguido: el juego no sabe volver al mapa así. */
  private keepOneUp(party: Uint8Array, count: number): void {
    const mons = Array.from({ length: count }, (_, i) => slotOf(party, i));
    if (mons.some(canFight)) return;
    const first = mons.find((raw) => decodePartyPk3(raw)?.egg === false);
    const up = first && editPk3(first, (mon) => mon.setUint16(PK3.hp, 1, true));
    if (up) first.set(up);
  }

  /** Reparte la experiencia entre los de esta partida. `before`: el equipo al empezar. */
  private *share(before: Uint8Array, count: number): Generator<void, NonNullable<DuoOutcome['exp']>> {
    const { percent, cap } = this.deps.asked();
    const first = this.side * EACH;
    const fighting = this.fighters({ raw: before, count });
    const owner = this.trainerId();
    const now = this.read(this.game.version.party, PARTY_BYTES).slice();
    const team = Array.from({ length: count }, (_, i): Fighter & { mon: PartyMon3 | null; exp: number; raw: Uint8Array } => {
      const raw = slotOf(now, i);
      const mon = decodePartyPk3(raw);
      let exp = 0;
      let species = 0;
      editPk3(raw, (plain) => ((exp = plain.getUint32(PK3.exp, true)), (species = plain.getUint16(PK3.species, true))));
      const top = mon ? (expAt(this.game, species, Math.min(cap ?? MAX_LEVEL, MAX_LEVEL)) ?? 0) : 0;
      const place = fighting.indexOf(i);
      return {
        slot: place < 0 ? null : first + place,
        able: canFight(slotOf(before, i)),
        level: mon?.level ?? 0,
        item: mon?.item ?? 0,
        traded: u32At(raw, PK3.trainerId) !== owner,
        room: Math.max(0, top - exp),
        evs: mon ? [mon.evs.hp, mon.evs.atk, mon.evs.def, mon.evs.spe, mon.evs.spa, mon.evs.spd] : [0, 0, 0, 0, 0, 0],
        mon,
        exp,
        raw,
      };
    });
    const gains = gainsOf(this.fallen, team, (species) => readYield(this.game, species), percent);
    const paid: NonNullable<DuoOutcome['exp']> = [];
    let rose = 0;
    try {
      for (const [i, { exp, evs }] of gains.entries()) {
        const { mon, raw, exp: had } = team[i];
        if (!mon || !exp) continue;
        const trained = editPk3(raw, (plain) => {
          plain.setUint32(PK3.exp, had + exp, true);
          evs.forEach((ev, stat) => plain.setUint8(PK3.evs + stat, ev));
        });
        if (!trained) continue;
        const at = this.game.version.party + i * PK3_PARTY_SIZE;
        this.write(at, trained);
        yield* this.call(this.game.version.functions.monStats, [at]); // el nivel, las características y los PS que suben con él
        const level = this.read(at + PK3.level, 1)[0];
        if (level > mon.level) {
          rose |= 1 << i;
          this.learnUpTo(at, mon, level);
        }
        paid.push({ name: mon.nickname, exp, ...(level > mon.level ? { level } : {}) });
      }
    } catch (err) {
      if (!(err instanceof GaveUp)) throw err;
    }
    this.write(RAM.leveledUp, Uint8Array.of(rose)); // de estos mira el juego después si evolucionan
    return paid;
  }

  /** Lo que aprende de un nivel a otro. Lo que no le cabe lo decide el jugador. */
  private learnUpTo(at: number, { pid, nickname, level: from }: PartyMon3, to: number): void {
    const raw = this.read(at, PK3_PARTY_SIZE).slice();
    let species = 0;
    editPk3(raw, (plain) => (species = plain.getUint16(PK3.species, true)));
    let now: Uint8Array = raw;
    for (const { id, level } of learnedBy(this.game, species)) {
      if (level <= from || level > to) continue;
      const knows = decodePartyPk3(now)?.moves.map((m) => m.id) ?? [];
      if (knows.includes(id)) continue;
      if (knows.length < MOVES) now = editPk3(now, (plain) => this.setMove(plain, knows.length, id)) ?? now;
      else if (!this.toLearn.some((m) => m.pid === pid && m.move === id)) this.toLearn.push({ pid, name: nickname, move: id, knows });
    }
    if (now !== raw) this.write(at, now);
  }

  /** El movimiento de ese hueco, con sus PP y sin Más PP. */
  private setMove(plain: DataView, i: number, move: number): void {
    const { row, pp } = cartridge.move;
    plain.setUint16(PK3.moves + i * 2, move, true);
    plain.setUint8(PK3.pp + i, move ? this.read(u32(this.game, ROM + cartridge.tables.moveData) + move * row + pp, 1)[0] : 0);
    plain.setUint8(PK3.ppUps, plain.getUint8(PK3.ppUps) & ~(3 << (i * 2)));
  }

  /** Le enseña el que ha dicho el jugador, con el mapa libre. */
  private *teach(wanted: { pid: number; move: number; instead: number }): Script {
    while (!this.free()) yield;
    const team = this.team();
    const i = team ? Array.from({ length: team.count }, (_, k) => slotOf(team.raw, k)).findIndex((raw) => u32At(raw, PK3.pid) === wanted.pid) : -1;
    const taught = i < 0 ? null : editPk3(slotOf(team!.raw, i), (plain) => this.setMove(plain, wanted.instead, wanted.move));
    if (i >= 0 && !taught) return; // el juego lo está mirando: en otro fotograma
    if (taught) this.write(this.game.version.party + i * PK3_PARTY_SIZE, taught);
    this.taught.splice(this.taught.indexOf(wanted), 1); // ya lo sabe, o ya no está en el equipo
  }

  // ---- Los rivales

  /** Un entrenador solo lleva los dos puestos de su lado. Si no tiene más que un Pokémon, se le presta otro parecido, de otro entrenador. */
  private *borrow(trainer: number, settings?: DuoSettings): Script {
    const trainers = this.trainers!;
    if (trainers.teams[trainer]?.mons.length !== 1) return;
    if (settings && extrasFor(trainers, trainer, settings.difficulty, TEAM).length > 0) return;
    const spare = spareFor(trainers.teams, trainers.previous, trainer);
    if (!spare) throw new GaveUp();
    yield* this.create(1, trainer, trainers.teams[spare.trainer]!.mons[spare.slot]);
  }

  /** Los rivales, con los ajustes: los Pokémon de más de un jefe y, después, los niveles. El premio no cambia: sale de la ROM. */
  private *toughen(ids: readonly number[], settings: DuoSettings, level: number | undefined): Script {
    const trainers = this.trainers!;
    const capacity = ids.length > 1 ? EACH : TEAM;
    for (const [k, trainer] of ids.entries()) {
      const from = k * EACH;
      const team = trainers.teams[trainer];
      const count = () => Array.from({ length: capacity }, (_, i) => this.foe(from + i)).filter((raw) => !isEmptySlot(raw)).length;
      // El juego ya ha recortado a tres los equipos de dos entrenadores.
      if (team && team.mons.length <= capacity)
        for (const mon of extrasFor(trainers, trainer, settings.difficulty, capacity)) yield* this.create(from + count(), trainer, mon);
      const offset = isBoss(trainer) ? settings.bosses : settings.trainers;
      if (offset === null || level === undefined) continue;
      const goal = Math.max(1, Math.min(MAX_LEVEL, level + offset));
      for (let i = 0; i < count(); i++) yield* this.raise(from + i, goal, (team?.moves ?? false) && i < team!.mons.length);
    }
  }

  private foe = (slot: number): Uint8Array => this.read(RAM.foes + slot * PK3_PARTY_SIZE, PK3_PARTY_SIZE).slice();

  /** El juego crea uno en ese hueco del rival, sin objeto y con los movimientos de su nivel. */
  private *create(slot: number, trainer: number, { species, level }: { species: number; level: number }): Script {
    const at = RAM.foes + slot * PK3_PARTY_SIZE;
    yield* this.call(this.game.version.functions.createMon, [at, species, level, EXTRA.iv, 1, EXTRA.pid + trainer * 8 + slot, EXTRA.anyOwner, 0]);
    if (decodePartyPk3(this.foe(slot))?.level !== level) throw new GaveUp();
  }

  /** Sube a uno que no llega, sin cambiar de especie. Los movimientos propios de un entrenador se conservan. */
  private *raise(slot: number, goal: number, ownMoves: boolean): Script {
    const raw = this.foe(slot);
    const mon = decodePartyPk3(raw);
    if (!mon) throw new GaveUp();
    if (mon.level >= goal) return;
    const at = RAM.foes + slot * PK3_PARTY_SIZE;
    const grown = editPk3(raw, (plain) => {
      const species = plain.getUint16(PK3.species, true);
      plain.setUint32(PK3.exp, expAt(this.game, species, goal) ?? 0, true);
      if (ownMoves) return;
      const known = [...new Set(learnedBy(this.game, species).flatMap(({ id, level }) => (level <= goal ? [id] : [])))].slice(-MOVES);
      for (let i = 0; i < MOVES; i++) this.setMove(plain, i, known[i] ?? 0);
    });
    if (!grown) throw new GaveUp();
    this.write(at, grown);
    yield* this.call(this.game.version.functions.monStats, [at]);
    const healed = editPk3(this.foe(slot), (plain) => plain.setUint16(PK3.hp, plain.getUint16(PK3.maxHp, true), true));
    if (!healed || decodePartyPk3(healed)?.level !== goal) throw new GaveUp();
    this.write(at, healed);
  }

  // ---- El final

  private finish(result: DuoOutcome['result'], prize = 0, exp: NonNullable<DuoOutcome['exp']> = []): void {
    const { trainers, names } = this.current ?? { trainers: [], names: [] };
    const levels = exp.flatMap(({ name, level }) => (level === undefined ? [] : [{ name, level }]));
    this.ended = { result, trainers, names, prize, levels, ...(exp.length ? { exp } : {}) };
    this.reset();
  }

  private reset(): void {
    this.state = 'idle';
    this.current = null;
    this.script = null;
    this.wayBack = null;
    this.own = null;
    this.linked = this.settled = this.waiting = this.beside = false;
    this.inbox = Duel.empty();
  }

  /** Se cierra la sesión: un combate a medias vuelve a antes. */
  dispose(): void {
    if (this.state !== 'idle' && this.state !== 'challenged' && this.state !== 'solo' && !this.settled) this.partnerGone();
    if (this.program && this.held()) this.set({ release: 1 });
  }

  // ---- La partida y el combate

  private held = (): boolean => !!this.program && this.word('held') !== 0;

  /** Lo manda el otro: un número fuera de la tabla haría que el juego leyera lo que no es. */
  private canLoad({ trainers }: DuoChallenge): boolean {
    const { teams } = this.trainers ?? { teams: [] };
    return trainers.length >= 1 && trainers.length <= 2 && trainers.every((id) => Number.isInteger(id) && id > 0 && (teams[id]?.mons.length ?? 0) > 0);
  }

  /** El equipo que tiene ahora el juego, o null si no se puede leer. */
  private team(): Team | null {
    const { party, partyCount } = this.game.version;
    const raw = view(this.game, party, PARTY_BYTES)?.raw;
    const count = view(this.game, partyCount, 1)?.raw[0] ?? 0;
    return raw && count <= PARTY_SIZE ? { raw, count: this.beside ? Math.min(EACH, count) : count, whole: count } : null;
  }
  private writeParty({ raw, count, whole = count }: Team): void {
    this.write(this.game.version.party, raw);
    this.write(this.game.version.partyCount, Uint8Array.of(whole));
  }
  /** Los huecos de los que luchan: los tres primeros que pueden. */
  private fighters = ({ raw, count }: Team): number[] =>
    Array.from({ length: count }, (_, i) => i)
      .filter((i) => canFight(slotOf(raw, i)))
      .slice(0, EACH);

  private flag = (id: number): boolean => {
    const at = inBlock(this.game, this.game.version.saveBlock1, layout.items.flags.at + (id >> 3), 1);
    return at !== null && ((at.getUint8(0) >> (id & 7)) & 1) === 1;
  };
  private trainerId(): number {
    const { profile } = layout.story;
    return inBlock(this.game, this.game.version.saveBlock2, profile.trainerId, 4)?.getUint32(0, true) ?? 0;
  }
  private moneyKey = (): number => inBlock(this.game, this.game.version.saveBlock2, layout.story.profile.key, 4)?.getUint32(0, true) ?? 0;
  private money = (): number => ((inBlock(this.game, this.game.version.saveBlock1, MONEY.at, 4)?.getUint32(0, true) ?? 0) ^ this.moneyKey()) >>> 0;
  /** El premio, al del compañero: su juego no lo ha contado. */
  private pay(prize: number): void {
    this.write(this.u32(this.game.version.saveBlock1) + MONEY.at, words(Math.min(MONEY.most, this.money() + prize) ^ this.moneyKey()));
  }

  // ---- Hablar con el juego

  private *until<T>(get: () => T | null, ms = HELLO_MS, meanwhile?: () => void): Generator<void, T> {
    const limit = this.now() + ms;
    for (;;) {
      const value = get();
      if (value !== null) return value;
      if (this.now() > limit) throw new GaveUp();
      meanwhile?.();
      if (this.word('stop')) this.set({ stop: PATIENCE });
      yield;
    }
  }
  private untilStopped = () => this.until(() => (this.word('stopped') && this.word('stop') ? true : null));
  private *untilKept(): Script {
    while (!this.word('kept')) {
      this.set({ keep: PATIENCE });
      // Sin nuestro código en marcha es que se ha cargado un estado de antes.
      if (!inBattle(this.game)) throw new GaveUp();
      yield;
    }
    this.set({ keep: PATIENCE });
  }

  /** Llama a una función del juego mientras el combate está retenido. */
  private *call(func: number, args: readonly number[]): Script {
    this.write(wordAt('arg0'), words(...Array.from({ length: 8 }, (_, i) => args[i] ?? 0)));
    this.set({ func: func | 1 });
    yield* this.until(
      () => (this.word('func') === 0 ? true : null),
      CALL_MS,
      () => this.set(this.word('keep') ? { keep: PATIENCE } : { stop: PATIENCE }),
    );
  }

  private word = (word: Word): number => this.u32(wordAt(word));
  private set(values: Partial<Record<Word, number>>): void {
    for (const [word, value] of Object.entries(values) as [Word, number][]) this.write(wordAt(word), words(value));
  }

  /** Lo que hay ahí. El juego siempre tiene esa memoria: si no, es que ya no está en marcha. */
  private read(address: number, length: number): Uint8Array {
    const raw = view(this.game, address, length)?.raw;
    if (!raw) throw new GaveUp();
    return raw;
  }
  private write = (address: number, data: Uint8Array): void => void this.game.memory.write(this.game.region, address, data);
  private u32 = (address: number): number => u32(this.game, address);
}
