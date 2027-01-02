// Un combate en pareja en Esmeralda (ADR 0038): retiene el combate de un entrenador, mete al compañero en él y, al acabar, le devuelve a
// cada juego su equipo, con lo suyo ganado. Lo que pasa dentro del juego lo explica `program.ts`; aquí están los pasos, en guiones
// (generadores) que avanzan un poco en cada fotograma.
//
// El combate lo lleva entero el juego del retado. El del compañero recibe los equipos ya hechos y repite en su pantalla lo que aquel
// ordena: lo único que decide es lo que elige su jugador. Cada uno lucha con sus tres primeros que puedan, así que los dos equipos caben
// en el del jugador: los tres primeros huecos, del retado, y los demás, del compañero.
//
// Los combates entre jugadores (ADR 0058, `player`) van igual, con el equipo entero de cada uno: lo lleva el juego del lado 0, y el otro lo
// ve desde su lado.
import { MemoryView, type Unavailable, unavailable } from '@ss-link/core';
import {
  type BattleResult,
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
  fromWire,
  internalSpecies3,
  nationalSpecies3,
  type PartyMon3,
  PK3,
  parseWirePokemon,
  PK3_PARTY_SIZE,
  type PlayerBattle,
  spareFor,
  toWire,
} from '@ss-link/family-pokemon';
import { cartridge, program as layout } from '../game';
import type { GameCode } from '../overworld/code';
import { readField } from '../overworld/field';
import { install, Loans } from '../patch';
import { type Game, inBlock, inBattle, PARTY_SIZE, started, u32, view } from '../readers';
import { extrasFor, isBoss } from './difficulty';
import { type Fallen, type Fighter, gainsOf, readFallen } from './gains';
import { ownedBy } from './catch';
import { aheadOf, CLEARED, seatOf } from './league';
import {
  ballTexts,
  buildDuo,
  CODE_AT,
  DATA_AT,
  DATA_SIZE,
  type DuoProgram,
  type DuringOptions,
  FLAG,
  IN,
  KIND,
  LAST_BALL,
  LINKED,
  NAME,
  ORDER,
  OUT,
  PRINTS,
  RAM,
  RECORD,
  SCRIPTS,
  SPEECH,
  type Tables,
  tablesAt,
  VERSUS,
  type Word,
  wordAt,
  words,
} from './program';
import { expAt, learnedBy, readTrainers, readYield, type Trainers } from './trainers';
import { Faced } from './versus';
import { secondWild, type Wild, wildSlots } from './wild';
import {
  answerPacket,
  callNote,
  caughtPacket,
  EACH,
  END_OF_TEXT,
  endPacket,
  fitsVersus,
  flagsFor,
  type Hello,
  helloPacket,
  isEmptySlot,
  isLost,
  isSafe,
  NAME_SIZE,
  type Note,
  orderPackets,
  OUTCOME,
  PACKET,
  PARTNER,
  readAnswer,
  readEnd,
  readHello,
  readNotes,
  readRival,
  readSpeech,
  readTeams,
  type Rival,
  rivalPacket,
  scorePacket,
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
/** Las clases de combate que se retienen: el de un entrenador, el que se pelea junto a Máximo, que tapa la pantalla al estilo Magma, y el de un salvaje. */
const HELD = { trainer: 1, beside: 2, wild: 3 };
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
/** Lo que hace el combate de ahora: seguir un guion, o intentar acabar. */
const ACTION = { script: 10, tryFinish: 11 };
/** La música al vencer a unos salvajes, y el texto que dice que alguien lanza una Ball: dónde va su número y el del objeto. */
const VICTORY = 353;
const USED_ITEM = { text: 257, at: 2, item: 8 };
/** En el primer bloque, con clave: cuántos se han capturado en la partida. */
const CAPTURES = 0x159c + 11 * 4;
/** Las cajas del PC: dónde empiezan, cuántos caben, lo que ocupa cada uno y lo que dice que hay alguien. */
const BOXES = { at: 4, slots: 14 * 30, size: 80, flags: 0x13, taken: 2 };
/** Los IV al azar del juego, y que el dueño sea el jugador. */
const WILD = { iv: 32, owner: 0 };
/** En `main`, adónde se vuelve tras el combate. */
const AFTER = 0x08;
/** Al salir uno del rival, qué orden es y dónde dice su hueco. */
const SWITCH_IN = { order: 5, slot: 1 };
const SEEN = 2;
/** De los datos de cada combatiente, su PID y su dueño: los enseña la ficha de la Pokédex al capturarlo. */
const BATTLER = { size: layout.battler.size, pid: layout.battler.pid, owner: 0x54 };
/** El idioma de un Pokémon, con los números del juego. */
const LANGUAGE: Record<string, number> = { en: 2, es: 7 };
const EMERALD = 3;
/** Los de más de un jefe: con IV medios y un PID suyo, y el dueño al azar, de modo que no sea variocolor. */
const EXTRA = { iv: 15, pid: 0x4000_0000, anyOwner: 2 };
const MAX_LEVEL = 100;
const MOVES = 4;
/**
 * Entre jugadores: la entrada, el entrenador contra el que se abre el combate (el juego prepara su equipo, y ahí va después el del otro) y
 * el número que tiene para el juego quien juega por cable. Los combatientes impares son los del lado 1.
 */
const RIVAL = { transition: 3, standIn: 318, id: 0x800, mine: 0b1010 };
/** Cuánto se espera al final de un reto si el otro se ha ido cuando ya estaba decidido, y cada cuánto se cuentan los que pueden luchar. */
const CLOSE_MS = 3000;
const COUNT_MS = 1000;
const RESULT: Record<number, BattleResult> = { [OUTCOME.won]: 'won', [OUTCOME.lost]: 'lost', [OUTCOME.drawn]: 'draw' };
const OPPOSITE: Record<BattleResult, BattleResult> = { won: 'lost', lost: 'won', draw: 'draw' };
/** Cómo queda para el juego un combate que ha huido alguno: se queda en lo demás. */
const FLED = 0x80;

export interface DuelDeps {
  /** Por donde se pide al juego que empiece el combate del compañero. */
  code: GameCode;
  /** El reparto (ADR 0044) y el tope (ADR 0056) de este jugador. */
  asked(): { percent: number; cap: number | null };
  now?: () => number;
  /** De 0 a 1. */
  random?: () => number;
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

/** Un reto con otro jugador, desde que se reserva el mapa. */
interface Contest {
  wager: number;
  exp: boolean;
  double: boolean;
  /** El equipo de antes: es el que queda, más lo ganado. */
  before: Team;
  /** El del otro, en sus seis huecos. */
  rival: Uint8Array;
  prepared: boolean;
  started: boolean;
  /** El juego ha dejado el mapa: para cancelarlo hay que volver atrás. */
  entered: boolean;
  faced: Faced | null;
  /** Cómo ha quedado para este jugador. */
  result: BattleResult | null;
  /** Lo último que ha dicho el juego: vale cuando lo repite. */
  said: number;
  /** El otro se ha ido con el combate decidido. */
  leftAt: number | null;
  lostAt: number | null;
  /** Solo falta liquidarlo. */
  closing: boolean;
}

export class Duel implements DuoBattle {
  private readonly now: () => number;
  private readonly loans: Loans;
  private trainers: Trainers | null = null;
  /** Null si el programa no es el que conocemos. */
  private program: DuoProgram | null | undefined;
  /** El código está puesto en este fotograma. */
  private installed = false;
  private partner = false;
  /** Además, está cerca: se retienen los salvajes. */
  private nearby = false;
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
    rival: Rival | null;
    teams: Teams | null;
    speech: Uint8Array[];
    ready: boolean;
    end: { outcome: number; prize: number } | null;
    caught: Uint8Array | null;
    notes: Uint8Array[];
    answers: { battler: number; data: Uint8Array }[];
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
  /** El segundo de los salvajes retenidos. */
  private second: Wild | null = null;
  /** Los salvajes retenidos se han anulado: el combate retenido espera a ser el de la pareja. */
  private dropped = false;
  /** Con unos salvajes: las Balls que había al empezar, y las que ha lanzado este jugador. */
  private balls: { before: Map<number, number>; thrown: number[] } | null = null;
  /** El equipo que tenía esta partida al empezar, cuando ya se le ha devuelto. */
  private returned: Uint8Array | null = null;
  /** El momento de antes del combate: si alguien se va, se vuelve a él. */
  private wayBack: { back(): boolean } | null = null;
  private lost = false;
  private ended: DuoOutcome | null = null;
  private readonly toLearn: DuoMove[] = [];
  /** Los que el jugador ya ha dicho que aprendan, hasta que el mapa quede libre. */
  private readonly taught: { pid: number; move: number; instead: number }[] = [];

  private contest: Contest | null = null;
  /** Alguien ha preguntado por los retos: el código tiene que estar puesto aunque no haya pareja. */
  private versus = false;
  private counted = { at: -Infinity, fighters: 0 };
  /** Lo que falta por deshacer si la vuelta al momento de antes ha fallado: con ese resultado, o null si se ha cancelado. */
  private undoing: { result: BattleResult | null } | null = null;
  private versusResult: BattleResult | null = null;

  readonly player: PlayerBattle = {
    status: () => {
      this.versus = true;
      const { texts } = this.game;
      if (this.now() - this.counted.at >= COUNT_MS) {
        const team = started(this.game) ? this.team() : null;
        this.counted = { at: this.now(), fighters: team ? this.able(team).length : 0 };
      }
      const { fighters } = this.counted;
      const never = this.program === null || this.deps.code.unknown;
      const free = fighters > 0 && !this.contest && !this.script && this.phase() === 'idle' && !this.held() && this.free();
      return {
        rules: 'emerald',
        format: 'pk3',
        money: started(this.game) ? Math.min(this.money(), MONEY.most) : 0,
        fighters,
        busy: never ? texts.noVersus : free ? null : texts.battleBusy,
      };
    },
    reserve: () => {
      if (this.player.status().busy !== null) return null;
      const now = this.team();
      if (!now) return null;
      const before = { ...now, raw: now.raw.slice() };
      const mons = Array.from({ length: now.count }, (_, i) => toWire(slotOf(before.raw, i), 'pk3'));
      const wayBack = mons.every((mon) => parseWirePokemon(mon)) ? this.game.memory.checkpoint() : null;
      if (!wayBack) return null;
      this.versusResult = null;
      this.contest = {
        wager: 0,
        exp: false,
        double: false,
        before,
        rival: new Uint8Array(PARTY_BYTES),
        prepared: false,
        started: false,
        entered: false,
        faced: null,
        result: null,
        said: 0,
        leftAt: null,
        lostAt: null,
        closing: false,
      };
      this.current = { trainers: [], names: [] };
      this.begin('joining', 0, this.asRival(this.contest));
      this.wayBack = wayBack;
      this.set({ armed: 0, wild: 0 });
      this.deps.code.hold();
      return mons;
    },
    prepare: (side, { wager, exp, double }, rival) => {
      const { contest } = this;
      const needed = double ? 2 : 1;
      if (!contest || contest.prepared || !Number.isInteger(wager) || wager < 0 || wager > Math.min(this.money(), MONEY.most)) return false;
      if (rival.length > PARTY_SIZE || !rival.every((mon) => mon.format === 'pk3' && parseWirePokemon(mon))) return false;
      rival.forEach((mon, i) => contest.rival.set(fromWire(mon), i * PK3_PARTY_SIZE));
      if ([contest.before, { raw: contest.rival, count: rival.length }].some((team) => this.able(team).length < needed)) return false;
      Object.assign(contest, { wager, exp, double, prepared: true });
      this.side = side;
      return true;
    },
    cancel: () => {
      if (this.contest && !this.contest.started) this.rollback(null);
    },
    start: () => {
      if (this.contest?.prepared) this.contest.started = true;
    },
    exchange: (received) => {
      if (this.undoing) this.rollback(this.undoing.result);
      const { contest } = this;
      if (!contest?.started || this.undoing) return [];
      if (!contest.closing) {
        if (!received.every(fitsVersus)) {
          this.rollback(contest.result ?? 'draw');
          return [];
        }
        this.receive(received);
      }
      return this.play(contest);
    },
    surrender: () => this.depart('lost'),
    opponentLeft: () => this.depart('won'),
    outcome: () => this.versusResult,
  };

  constructor(
    private readonly game: Game,
    private readonly deps: DuelDeps,
  ) {
    this.now = deps.now ?? (() => Date.now());
    this.loans = new Loans(game, LOANS_AT);
  }

  private static empty(): Duel['inbox'] {
    return { hello: null, rival: null, teams: null, speech: [], ready: false, end: null, caught: null, notes: [], answers: [] };
  }

  // ---- Lo que ve la aplicación

  available(): true | Unavailable {
    const { texts } = this.game;
    if (this.program === null) return unavailable(texts.noDuo);
    const team = started(this.game) ? this.team() : null;
    if (!team?.count) return unavailable(texts.notStarted);
    return this.fighters(team).length > 0 || unavailable(texts.noneAble);
  }

  expect(partner: boolean, wild = false): void {
    this.partner = partner;
    this.nearby = partner && wild;
  }

  /** Si puede unirse ya a dos salvajes de la pareja: no hay espera, así que el mapa tiene que estar libre ahora. Con un Repelente, a solas. */
  wildReady(): boolean {
    const { version } = this.game;
    if (this.phase() !== 'idle' || !this.checked.able || !this.free()) return false;
    const steps = inBlock(this.game, version.saveBlock1, layout.repel, 1)?.getUint8(0);
    return steps === 0 && this.read(version.wildDisabled, 1)[0] === 0;
  }

  /** La pareja ha encontrado los suyos a la vez: el combate retenido pasa a ser ese (`join`), y estos no salen. */
  drop(): void {
    if (this.state !== 'challenged' || !this.current?.wild || !this.held()) return;
    this.reset();
    this.dropped = true;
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
    if (this.contest) return null;
    // Mientras se prepara, el combate ya es con compañero, pero el equipo aún es el de siempre.
    const preparing = (this.state === 'joining' || this.state === 'fighting') && !this.settled;
    const own = this.own ?? (preparing ? this.team() : null);
    if (!own) return null;
    const { party } = this.game.version;
    const raw = this.updated(own);
    return { team: new MemoryView({ name: 'equipo', base: party, size: raw.length }, raw), count: own.count, side: this.side };
  }

  /** Se combate con otro jugador. */
  facing = (): boolean => this.contest?.started === true;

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
    const waiting = this.dropped && this.held();
    this.dropped = false;
    this.begin('joining', 1, waiting ? this.asBeside() : this.asPartner());
  }

  cancel(): void {
    if (this.state !== 'joining' || this.contest) return;
    this.script = null;
    this.giveUp();
  }

  partnerGone(): void {
    if (this.contest) return;
    if (this.state === 'joining') return this.cancel();
    if (this.state !== 'fighting' || this.settled) return;
    this.script = null;
    this.giveUp();
  }

  exchange(received: readonly DuoPacket[]): DuoPacket[] {
    if (this.undoing) this.rollback(this.undoing.result);
    if (this.contest) {
      // Reservado, el mapa espera quieto. Desde que empieza lo lleva `player`, que es quien manda los paquetes.
      if (!this.contest.started) this.play(this.contest);
      return [];
    }
    if (this.lost) this.giveUp();
    if ((this.state === 'fighting' || this.state === 'joining') && !this.settled) {
      if (received.every(isSafe)) this.receive(received);
      else this.partnerGone();
    }
    this.installed = this.keepAlive();
    if (!this.installed) return [];
    if (this.now() - this.checked.at >= CHECK_MS) this.checked = { at: this.now(), able: this.available() === true };
    const waits = this.state === 'idle' ? (this.partner || this.soloActive()) && this.checked.able : this.state === 'challenged' || this.waiting;
    this.set({ armed: waits ? PATIENCE : 0, wild: waits && (this.state !== 'idle' || this.nearby || this.dropped) ? PATIENCE : 0 });
    if (this.dropped) {
      this.dropped = false; // nadie se ha unido a los de la pareja: los suyos siguen
      this.letGo();
    }
    // Un estado cargado mientras se esperaba a la pareja: el combate retenido ya no está, y el reto no vale.
    if (this.state === 'challenged' && !this.held()) this.reset();
    if (this.state === 'idle' && this.held() && !this.word('release')) this.hold();
    if (this.state === 'idle' && !this.script && this.taught.length > 0) this.script = this.teach(this.taught[0]);
    if (this.linked) this.carry();
    if (this.script) this.advance(this.script);
    return this.outbox.splice(0);
  }

  /** Los dos textos de una Ball, como los lleva la ROM. */
  private texts: Uint8Array[] = [];
  private textAt(address: number): Uint8Array {
    const raw = this.read(address, SPEECH.size);
    return raw.slice(0, raw.indexOf(END_OF_TEXT) + 1);
  }

  /** El combate sigue retenido mientras el otro se prepara. */
  private waiting = false;

  // ---- Los retos entre jugadores

  /** Un fotograma de un reto. */
  private play(contest: Contest): DuoPacket[] {
    this.installed = this.keepAlive();
    if (!this.installed) {
      contest.lostAt ??= this.now();
      if (this.now() - contest.lostAt > CALL_MS) this.giveUp();
      return [];
    }
    contest.lostAt = null;
    if (!contest.entered || contest.closing) this.deps.code.hold(); // el jugador no se mueve
    if (this.linked) this.carry();
    if (this.linked) this.decide(contest);
    if (this.script) this.advance(this.script);
    return this.outbox.splice(0);
  }

  /** El del lado 0 dice cómo ha quedado en cuanto lo sabe: si alguien se va mientras se ven los últimos textos, los dos dicen lo mismo. */
  private decide(contest: Contest): void {
    if (this.side !== 0 || contest.result || !(this.u32(this.game.version.battleFlags) & FLAG.cable)) return;
    const outcome = this.read(RAM.outcome, 1)[0] & ~FLED;
    if (RESULT[outcome] && contest.said === outcome) {
      contest.result = RESULT[outcome];
      this.outbox.push(scorePacket(outcome));
    }
    contest.said = outcome;
  }

  /** Alguno de los dos se va. Con el combate decidido, lo que cuenta es lo que ha pasado: solo falta que acabe este juego. */
  private depart(result: 'won' | 'lost'): void {
    const { contest } = this;
    if (!contest?.started || contest.closing || this.undoing) return;
    if (contest.result) contest.leftAt ??= this.now();
    else this.rollback(result);
  }

  /** Vuelve a antes del reto y lo liquida con ese resultado: null, si no ha llegado a empezar. */
  private rollback(result: BattleResult | null): void {
    const { contest } = this;
    if (!contest) return;
    if (contest.closing) return this.settle(contest.result); // el reparto no ha podido acabar: lo que falte se pierde
    if (contest.entered && this.wayBack && !this.wayBack.back()) {
      this.undoing = { result }; // se vuelve a probar en el siguiente fotograma
      return;
    }
    this.undoing = this.wayBack = this.script = null;
    this.linked = false;
    this.outbox = [];
    this.loans.back();
    // Un empate sin decidir es un reto que no ha podido seguir: no cuenta.
    const annulled = result === null || (result === 'draw' && contest.result === null);
    if (!contest.exp || annulled || !this.losses().length) return this.settle(result);
    contest.closing = true;
    contest.result = result;
    this.script = this.recover(contest, result);
  }

  /** Lo ganado, sobre el equipo de la partida, con el mapa quieto para que el jugador no lo cambie entre medias. Aquí nadie evoluciona. */
  private *recover({ before }: Contest, result: BattleResult): Script {
    try {
      yield* this.until(() => this.free() || null, CALL_MS);
      if (!this.sameTeam(before)) throw new GaveUp();
      yield* this.share(before.raw, before.count);
    } catch (err) {
      if (!(err instanceof GaveUp)) throw err;
    }
    this.settle(result);
  }

  /** La apuesta cambia de manos aquí, y solo aquí. */
  private settle(result: BattleResult | null): void {
    const { wager, started: began } = this.contest!;
    if (began && wager && (result === 'won' || result === 'lost')) this.pay(result === 'won' ? wager : -wager);
    this.contest = null;
    this.versusResult = result;
    if (this.program) this.set({ versus: 0 });
    this.counted.at = -Infinity;
    this.deps.code.letGo();
    this.reset();
  }

  /** Los del otro que han caído, con los nuestros que han tenido delante. */
  private losses = (): Fallen[] => this.fallen.filter(({ battler }) => (battler & 1) !== this.side);

  private sameTeam({ raw, count }: Team): boolean {
    const now = this.team();
    return now?.count === count && now.raw.every((b, i) => b === raw[i]);
  }

  private *asRival(contest: Contest): Script {
    while (!contest.started) yield;
    this.outbox.push(rivalPacket(this.side, this.me()));
    const other = yield* this.until(() => this.inbox.rival);
    // Si se ha cargado un estado, ese equipo ya no es el de la partida.
    if (!this.free() || !this.sameTeam(contest.before)) throw new GaveUp();
    this.face(contest, other);
    contest.entered = true;
    if (!this.deps.code.start({ func: this.program!.labels.enter, args: [RIVAL.transition, 0] })) throw new GaveUp();
    yield* this.untilStopped();
    this.write(RAM.foes, contest.rival);
    this.write(this.game.version.opponents, new Uint8Array(Uint16Array.of(RIVAL.id, 0).buffer));
    if (this.side === 1) this.outbox.push({ from: 1, type: PACKET.ready, data: new Uint8Array() });
    else yield* this.until(() => this.inbox.ready || null);
    this.linked = true;
    this.set({ keep: PATIENCE, record: this.side === 0 ? 1 : 0, stop: 0 });
    if (this.side === 0) {
      yield* this.untilKept();
      const outcome = this.read(RAM.outcome, 1)[0] & ~FLED;
      contest.result = RESULT[outcome] ?? 'draw';
      this.outbox.push(endPacket(RESULT[outcome] ? outcome : OUTCOME.drawn, 0));
    } else {
      yield* this.untilTold(contest);
      this.write(RAM.action, Uint8Array.of(ACTION.tryFinish));
      this.write(RAM.routine, words(this.game.version.functions.finishBattle | 1));
      yield* this.untilKept();
    }
    yield* this.leave(contest);
  }

  /** El del lado 1 espera al final, y a haber enseñado todo lo de antes. */
  private *untilTold(contest: Contest): Script {
    const late = () => contest.leftAt !== null && this.now() - contest.leftAt > CLOSE_MS;
    yield* this.until(
      () => this.inbox.end !== null || late() || null,
      Infinity,
      () => {
        if (!inBattle(this.game)) throw new GaveUp(); // se ha cargado un estado de antes
        this.set({ keep: PATIENCE });
      },
    );
    if (this.inbox.end) contest.result = OPPOSITE[RESULT[this.inbox.end.outcome]];
    yield* this.until(() => late() || (this.inbox.notes.length === 0 && this.u32(IN.at) === 0 && this.u32(RAM.busy) === 0) || null, HELLO_MS);
  }

  /** Con la pantalla en negro: el equipo vuelve a ser el de antes, con lo ganado si se ha acordado. */
  private *leave(contest: Contest): Script {
    const { before, exp, result } = contest;
    this.linked = false;
    this.writeParty(before);
    this.write(RAM.leveledUp, Uint8Array.of(0));
    if (exp) yield* this.share(before.raw, before.count);
    this.write(RAM.outcome, Uint8Array.of(OUTCOME.won)); // al perder, el juego llevaría al Centro Pokémon; y solo tras ganar mira quién evoluciona
    this.loans.back();
    this.set({ keep: 0, record: 0, func: 0 });
    yield;
    while (inBattle(this.game) || readField(this.game)?.busy !== false) yield;
    if (!exp) this.writeParty(before); // tras un combate, el juego puede repartir el Pokérus
    this.settle(result);
  }

  /** Lo que tiene que haber en el juego antes de que empiece uno entre jugadores. */
  private face({ double, before, rival }: Contest, other: Rival): void {
    const { version } = this.game;
    const single = !double;
    const [ours, theirs] = [this.able(before), this.able({ raw: rival, count: PARTY_SIZE })];
    const places = (this.side === 0 ? [0, 1] : [1, 0]).map((of) => [ours, theirs][of]);
    const first = single ? places.map((of) => of[0]) : [0, 1].flatMap((k) => places.map((of) => of[k]));
    this.contest!.faced = new Faced(first);
    this.write(DATA_AT, new Uint8Array(DATA_SIZE));
    this.set({
      side: this.side,
      versus: VERSUS,
      mine: this.side === 1 ? RIVAL.mine : 0,
      done: version.functions.rivalDone | 1,
      places: first[0] | (first[1] << 16),
      places1: single ? 0 : first[2] | (first[3] << 16),
      stop: PATIENCE,
    });
    this.write(OUT.at, words(0));
    this.write(IN.at, words(0, 0));
    this.write(version.battleFlags, words(FLAG.trainer | (single ? 0 : FLAG.double)));
    this.write(version.opponents, new Uint8Array(Uint16Array.of(RIVAL.standIn, 0).buffer));
    this.link(this.side === 0 ? [this.me(), other] : [other, this.me()], [0, 1, 2, 3]);
    if (!this.loans.put(this.program!.during({ side: this.side, single, versus: true }))) throw new GaveUp();
  }

  // ---- Los paquetes

  private receive(packets: readonly DuoPacket[]): void {
    const { inbox } = this;
    for (const { from, type, data } of packets) {
      if (from === this.side) continue;
      if (type === PACKET.hello) inbox.hello = readHello(data);
      else if (type === PACKET.rival) inbox.rival = readRival(data);
      else if (type === PACKET.score) this.contest!.result ??= OPPOSITE[RESULT[data[0]]];
      else if (type === PACKET.teams) inbox.teams = readTeams(data);
      else if (type === PACKET.speech) inbox.speech = readSpeech(data);
      else if (type === PACKET.ready) inbox.ready = true;
      else if (type === PACKET.caught) inbox.caught = data;
      else if (type === PACKET.orders) for (const note of readNotes(data)!) this.follow(note);
      else if (type === PACKET.answer) inbox.answers.push(readAnswer(data));
      else inbox.end = readEnd(data);
    }
  }

  /** Una orden del juego del retado, para el del compañero, con lo que aquel hace sin ordenarlo. */
  private follow(note: Note): void {
    const { notes, teams } = this.inbox;
    const what = note.kind & ~KIND.alone;
    if (this.contest) {
      this.witness(note);
      if (what === KIND.order) notes.push(note.raw);
      return;
    }
    this.counts(note);
    if (what === KIND.gains) {
      const fallen = readFallen(note.data);
      this.fallen.push(fallen);
      if (fallen.last && this.current?.wild) notes.push(callNote(this.game.version.functions.playSong, VICTORY));
    } else if (what === KIND.won) notes.push(callNote(this.game.version.functions.battleWon));
    else {
      notes.push(note.raw);
      if (teams && note.battler & 1 && note.data[0] === SWITCH_IN.order) notes.push(...this.sees(slotOf(teams.foes, note.data[SWITCH_IN.slot])));
    }
  }

  /** Entre jugadores: quién sale y quién cae, que es de donde sale la experiencia. */
  private witness({ kind, battler, data }: Note): void {
    const { faced } = this.contest!;
    const what = kind & ~KIND.alone & ~KIND.again;
    if (what === KIND.order && data[0] === SWITCH_IN.order) faced?.sends(battler, data[SWITCH_IN.slot]);
    if (what !== KIND.gains) return;
    const fallen = readFallen(data);
    this.fallen.push({ ...fallen, sent: faced?.falls(fallen.battler) ?? 0 });
  }

  /** Si es una Ball de este jugador, se apunta: las que elija y no llegue a lanzar se le devuelven. */
  private counts({ data, raw }: Note): void {
    const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
    if (!this.balls || data[0] !== ORDER.print || raw[RECORD.attacker] !== this.side * 2) return;
    if (view.getUint16(USED_ITEM.at, true) === USED_ITEM.text) this.balls.thrown.push(view.getUint16(USED_ITEM.item, true));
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
        if (!notes || this.word('lost')) return this.fail(); // sin esa orden, los dos se esperarían para siempre
        for (const note of notes) {
          if (this.contest) {
            this.witness(note);
            continue;
          }
          this.counts(note);
          if ((note.kind & ~KIND.alone) === KIND.gains) this.fallen.push(readFallen(note.data));
        }
        this.outbox.push(...orderPackets(settleNotes(notes)));
        this.write(OUT.at, words(0));
      }
      if (this.inbox.answers.length && !this.word('reply')) {
        const { battler, data } = this.inbox.answers.shift()!;
        this.set({ reply1: u32At(data, 0), reply2: u32At(data, 4), reply: battler + 1 });
      }
      return;
    }
    const answer = this.word('answer');
    if (answer) {
      this.outbox.push(answerPacket(answer - 1, this.read(wordAt('answer1'), 8).slice()));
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

  /** No puede seguir junto. */
  private fail(): void {
    if (this.contest) this.giveUp();
    else this.partnerGone();
  }

  // ---- El código dentro del juego

  /** Lo pone si hace falta. True si se puede usar. */
  private keepAlive(): boolean {
    if (this.program === null || !started(this.game)) return false;
    if (!this.partner && !this.versus && !this.soloActive() && this.state === 'idle' && !this.program) return false;
    if (!this.program) {
      const at = tablesAt(this.game.version);
      const tables = Object.fromEntries(Object.entries(at).map(([name, address]) => [name, this.u32(address)])) as unknown as Tables;
      this.texts = ballTexts(tables).map((text) => this.textAt(this.u32(text)));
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
    this.returned = this.balls = null;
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
    if (this.contest) return this.rollback(this.contest.result ?? (this.contest.prepared ? 'draw' : null));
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
    if (this.word('held') === HELD.wild) return this.holdWild();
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

  /**
   * Ha salido un salvaje al andar, y el combate espera. A solas quedan los de la Zona Safari, los de un guion, el errante y los de la
   * Pirámide y el Pike, que son de otra clase o vuelven a otro sitio, y los que no son de la tabla del mapa, como los de un brote.
   */
  private holdWild(): void {
    const { version } = this.game;
    const usual = this.nearby && this.u32(version.battleFlags) === 0 && this.u32(version.main + AFTER) === (version.functions.endWild | 1);
    const first = usual ? decodePartyPk3(this.foe(0)) : null;
    const place = first && inBlock(this.game, version.saveBlock1, layout.place.at, layout.place.size);
    const species = first && internalSpecies3(first.species);
    if (place && species) {
      const map = (place.getUint8(layout.place.group) << 8) | place.getUint8(layout.place.map);
      this.second = secondWild(wildSlots(this.game, map), { species, level: first.level }, this.deps.random ?? Math.random);
    } else this.second = null;
    const other = this.second && nationalSpecies3(this.second.species);
    if (!first || !other) return this.set({ release: 1 });
    this.current = { trainers: [], names: [], wild: { species: [first.species, other], transition: this.transition(), music: 0 } };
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
    const { trainers, wild } = this.current!;
    const single = trainers.length < 2;
    const mine = this.fighterLevel();
    this.outbox.push(helloPacket(0, this.hello()));
    this.prepare({ side: 0, single }, hello);
    this.waiting = false;
    this.set({ stop: PATIENCE, release: 1 });
    yield* this.untilStopped();

    if (wild) yield* this.meet(this.second!);
    else if (single) yield* this.borrow(trainers[0], settings);
    if (settings && !wild) yield* this.toughen(trainers, settings, mine && partnerLevel ? Math.min(mine, partnerLevel) : undefined);
    const money = this.money();
    const ours = this.shareParty(hello.mons);
    const foes = this.read(RAM.foes, PARTY_BYTES).slice();
    if (!wild) this.outbox.push(speechPacket([0, 1].map((i) => this.speech(i))));
    const scene = this.read(this.game.version.mapHeader + SCENE.map, 1)[0];
    this.outbox.push(teamsPacket({ environment: this.read(SCENE.environment, 1)[0], scene, single, ours, foes }));
    yield* this.until(() => this.inbox.ready || null);
    this.linked = true;
    this.set({ keep: PATIENCE, record: 1, stop: 0 });

    yield* this.untilKept();
    if (this.word('caught')) return yield* this.caught();
    const outcome = this.read(RAM.outcome, 1)[0];
    const prize = outcome === OUTCOME.won ? Math.max(0, this.money() - money) : 0;
    this.outbox.push(endPacket(outcome, prize));
    yield* this.close(outcome, prize);
  }

  /** El segundo salvaje, que crea el juego como al primero: con IV al azar y del jugador si lo captura. */
  private *meet({ species, level }: Wild): Script {
    yield* this.call(this.game.version.functions.createMon, [RAM.foes + PK3_PARTY_SIZE, species, level, WILD.iv, 0, 0, WILD.owner, 0]);
    if (decodePartyPk3(this.foe(1))?.level !== level) throw new GaveUp();
  }

  /**
   * En el juego del retado, la Ball de uno de los dos ha capturado a un salvaje. El combate acaba para los dos, y quien la ha lanzado sigue
   * con el guion de su juego: la Pokédex, el mote y el sitio donde guardarlo.
   */
  private *caught(): Script {
    const mon = this.foe(this.read(RAM.slots + this.read(RAM.target, 1)[0] * 2, 1)[0]);
    const own = this.read(RAM.attacker, 1)[0] === this.side * 2;
    if (!own) this.outbox.push(caughtPacket(mon));
    this.outbox.push(endPacket(OUTCOME.caught, 0));
    this.set({ record: 0 });
    if (own) return yield* this.keepCaught(mon);
    this.countCaught(-1); // este juego ya lo ha contado como suyo
    const { caught } = SCRIPTS;
    this.set({ after: this.u32(this.u32(this.game.version.functions.throwBall + caught.in) + caught.end), catch: 0 });
    yield* this.untilKept();
    yield* this.close(OUTCOME.caught, 0);
  }

  /** En el juego de quien lo ha capturado: con su equipo en su sitio, el juego lo guarda donde le quepa. */
  private *keepCaught(mon: Uint8Array): Script {
    this.settled = true;
    this.linked = false;
    this.giveBack(true);
    // El guion da por hecho que es el primer salvaje, y lo busca también enfrente de quien ha lanzado la Ball.
    this.write(RAM.foes, mon);
    this.write(RAM.slots + 2, new Uint8Array(2));
    this.write(RAM.attacker, Uint8Array.of(0, 1));
    this.write(RAM.battlers + BATTLER.size + BATTLER.pid, mon.subarray(PK3.pid, PK3.pid + 4));
    this.write(RAM.battlers + BATTLER.size + BATTLER.owner, mon.subarray(PK3.trainerId, PK3.trainerId + 4));
    this.set({ catch: 0 });
    yield* this.untilKept();
    yield* this.close(OUTCOME.caught, 0, decodePartyPk3(mon)?.nickname);
  }

  /** Lo que lleva el juego contado en la partida. */
  private countCaught(by: number): void {
    const at = this.u32(this.game.version.saveBlock1) + CAPTURES;
    const key = this.moneyKey();
    this.write(at, words(Math.max(0, ((this.u32(at) ^ key) >>> 0) + by) ^ key));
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
      const { intro, wild } = this.current!;
      const transition = (wild ?? intro)?.transition ?? 0;
      return this.deps.code.start({ func: this.program!.labels.enter, args: [transition < TRANSITIONS ? transition : 0, 0] });
    });
  }

  /** El compañero ya tenía un combate retenido, ante el mismo miembro de la Liga o con sus propios salvajes: ese pasa a ser el de los dos. */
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
    const { trainers, wild } = this.current!;
    const single = trainers.length < 2;
    this.prepare({ side: 1, single }, null);
    const ids = Uint16Array.of(trainers[0] ?? 0, trainers[1] ?? 0);
    this.write(this.game.version.opponents, new Uint8Array(ids.buffer));
    this.set({ curtain: 1, stop: PATIENCE });
    if (!start()) throw new GaveUp();
    this.outbox.push(helloPacket(1, this.hello()));
    const teams = yield* this.until(() => this.inbox.teams);
    if (teams.single !== single || !this.inbox.hello) throw new GaveUp();
    this.linkPartner(this.inbox.hello);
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

    const { outcome, prize } = yield* this.until(
      () => this.inbox.end,
      Infinity,
      () => this.set({ keep: PATIENCE }),
    );
    yield* this.until(() => (this.inbox.notes.length === 0 && this.u32(IN.at) === 0 && this.u32(RAM.busy) === 0 ? true : null), HELLO_MS);
    const { caught } = this.inbox;
    const { functions } = this.game.version;
    if (wild && caught) {
      this.countCaught(1);
      this.write(RAM.outcome, Uint8Array.of(0));
      this.write(RAM.turn, Uint8Array.of(0, ACTION.script));
      this.write(RAM.script, words(this.u32(functions.throwBall + SCRIPTS.caught.in) + SCRIPTS.caught.mark));
      this.write(RAM.routine, words(functions.runTurn | 1));
      return yield* this.keepCaught(ownedBy(caught, this.owner()));
    }
    this.write(RAM.action, Uint8Array.of(ACTION.tryFinish));
    this.write(RAM.outcome, Uint8Array.of(outcome));
    this.write(RAM.routine, words(functions.finishBattle | 1));
    yield* this.untilKept();
    if (prize) this.pay(prize);
    yield* this.close(outcome, prize);
  }

  /** Lo que tiene que haber en el juego antes de que empiece el combate. */
  private prepare(asked: DuringOptions, other: Hello | null): void {
    const wild = this.current?.wild !== undefined;
    const options = { ...asked, ...(wild ? { wild: { room: this.room() } } : {}) };
    const flags = flagsFor({ single: options.single, wild });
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
      mine: options.side === 1 ? 1 << PARTNER : 0,
      done: this.game.version.functions.partnerDone | 1,
      places: 0,
      places1: EACH | ((options.single ? 1 : EACH) << 16),
    });
    if (wild) this.readyBalls();
    this.write(OUT.at, words(0));
    this.write(IN.at, words(0, 0));
    this.write(this.game.version.battleFlags, words(flags.all));
    this.write(RAM.partner, new Uint8Array(Uint16Array.of(PARTNER_ID).buffer));
    if (other) this.linkPartner(other);
    if (!this.loans.put(this.program!.during(options))) throw new GaveUp();
  }

  /** Si en esta partida cabe otro Pokémon. */
  private room(): boolean {
    if ((this.team()?.count ?? 0) < PARTY_SIZE) return true;
    const boxes = this.u32(RAM.storage);
    const raw = boxes ? view(this.game, boxes + BOXES.at, BOXES.slots * BOXES.size)?.raw : null;
    return raw != null && Array.from({ length: BOXES.slots }, (_, i) => raw[i * BOXES.size + BOXES.flags]).some((flags) => !(flags & BOXES.taken));
  }

  /** Los textos de una Ball, donde se pueda cambiar quién la lanza y a quién, y la cuenta de las que hay. */
  private readyBalls(): void {
    const at = this.texts.map((text, i) => {
      this.write(SPEECH.at + i * SPEECH.size, text);
      const code = [NAME.player, NAME.left][i];
      return SPEECH.at + i * SPEECH.size + text.findIndex((b, k) => b === NAME.escape && text[k + 1] === code) + 1;
    });
    this.set({ thrower: at[0], prey: at[1], song: VICTORY, catch: PATIENCE });
    this.balls = { before: this.bagBalls(), thrown: [] };
  }

  /** Las Balls de la bolsa: cada objeto y cuántas. Las cantidades van con la mitad baja de la clave. */
  private bagBalls(): Map<number, number> {
    const { at, slots } = layout.story.bag.balls;
    const raw = inBlock(this.game, this.game.version.saveBlock1, at, slots * 4);
    const key = this.moneyKey() & 0xffff;
    const balls = new Map<number, number>();
    for (let i = 0; raw && i < slots; i++) {
      const item = raw.getUint16(i * 4, true);
      if (item >= 1 && item <= LAST_BALL) balls.set(item, (balls.get(item) ?? 0) + (raw.getUint16(i * 4 + 2, true) ^ key));
    }
    return balls;
  }

  /** El juego gasta la Ball al elegirla: si el combate acaba antes de que la lance, vuelve a la bolsa. */
  private *returnBalls(): Script {
    if (!this.balls) return;
    const { before, thrown } = this.balls;
    const now = this.bagBalls();
    for (const [item, had] of before) {
      const missing = had - (now.get(item) ?? 0) - thrown.filter((t) => t === item).length;
      if (missing > 0) yield* this.call(this.game.version.functions.addItem, [item, missing]);
    }
  }

  private linkPartner(other: Hello): void {
    const mine = this.hello();
    this.link(this.side === 0 ? [mine, other] : [other, mine], [0, 2, 1, 3]);
  }
  /**
   * La ficha de cada jugador, donde el juego busca la de los conectados por cable: de ahí salen el dibujo y el nombre del compañero o del
   * rival. `ids`: qué combatiente lleva cada uno.
   */
  private link(seats: readonly Rival[], ids: readonly number[]): void {
    const all = new Uint8Array(LINKED.size * 4);
    const dv = new DataView(all.buffer);
    for (let i = 0; i < 4; i++) {
      const at = i * LINKED.size;
      const who = seats[i] ?? seats[0];
      dv.setUint16(at + LINKED.version, EMERALD, true);
      all.set(who.name, at + LINKED.name);
      all[at + LINKED.gender] = who.girl ? 1 : 0;
      dv.setUint16(at + LINKED.id, ids[i], true);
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

  /** Cómo se llama el jugador, y si es la chica. */
  private me(): Rival {
    const { profile } = layout.story;
    const block = inBlock(this.game, this.game.version.saveBlock2, 0, profile.size);
    if (!block) throw new GaveUp();
    return { name: new Uint8Array(block.buffer, block.byteOffset + profile.name, NAME_SIZE).slice(), girl: block.getUint8(profile.gender) === 1 };
  }
  private hello(): Hello {
    const team = this.team();
    if (!team) throw new GaveUp();
    return { ...this.me(), mons: this.fighters(team).map((i) => slotOf(team.raw, i).slice()) };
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

  /** Cada juego recupera su equipo, con lo que les ha pasado a los suyos. */
  private giveBack(won: boolean): void {
    const own = this.own!;
    this.returned = own.raw.slice();
    const party = this.updated(own);
    if (won) this.keepOneUp(party, own.count);
    this.own = null;
    this.count = own.count;
    this.writeParty({ ...own, raw: party });
    // Ya es el combate de siempre, sin nadie más: los tres últimos huecos vuelven a ser de esta partida.
    if (!this.beside) this.write(this.game.version.battleFlags, words(this.u32(this.game.version.battleFlags) & ~(FLAG.multi | FLAG.partner)));
  }
  /** Los que tenía al empezar: lo capturado va detrás, y no gana nada. */
  private count = 0;

  /** El combate ha acabado, con la pantalla en negro: cada juego tiene su equipo, y se le da lo que han ganado los suyos. */
  private *close(outcome: number, prize: number, caught?: string): Script {
    this.settled = true; // desde aquí el combate cuenta, aunque el otro se vaya
    this.linked = false;
    const won = !isLost(outcome);
    if (!this.returned) this.giveBack(won);
    const exp = yield* this.share(this.returned!, this.count);
    yield* this.returnBalls();
    this.loans.back();
    this.set({ keep: 0, record: 0, func: 0 });
    this.wayBack = null;
    yield; // que salga de la retención antes de mirar
    const limit = this.now() + CALL_MS;
    while (readField(this.game) === null && this.now() < limit) yield;
    this.finish(won ? 'won' : 'lost', prize, exp, caught);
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
    // Entre jugadores lucha el equipo entero, en su sitio.
    const all = Array.from({ length: count }, (_, i) => i);
    const places = this.contest
      ? all
      : this.fighters({ raw: before, count }).reduce(
          (to, i, k) => to.with(i, first + k),
          all.map(() => -1),
        );
    const owner = this.trainerId();
    const now = this.read(this.game.version.party, PARTY_BYTES).slice();
    const team = Array.from({ length: count }, (_, i): Fighter & { mon: PartyMon3 | null; exp: number; raw: Uint8Array } => {
      const raw = slotOf(now, i);
      const mon = decodePartyPk3(raw);
      let exp = 0;
      let species = 0;
      editPk3(raw, (plain) => ((exp = plain.getUint32(PK3.exp, true)), (species = plain.getUint16(PK3.species, true))));
      const top = mon ? (expAt(this.game, species, Math.min(cap ?? MAX_LEVEL, MAX_LEVEL)) ?? 0) : 0;
      return {
        slot: places[i] < 0 ? null : places[i],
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
    const gains = gainsOf(this.contest ? this.losses() : this.fallen, team, (species) => readYield(this.game, species), {
      percent,
      trainer: !this.current?.wild,
    });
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

  private finish(result: DuoOutcome['result'], prize = 0, exp: NonNullable<DuoOutcome['exp']> = [], caught?: string): void {
    const { trainers, names } = this.current ?? { trainers: [], names: [] };
    const levels = exp.flatMap(({ name, level }) => (level === undefined ? [] : [{ name, level }]));
    this.ended = { result, trainers, names, prize, levels, ...(exp.length ? { exp } : {}), ...(caught ? { caught: [caught] } : {}) };
    this.reset();
  }

  private reset(): void {
    this.state = 'idle';
    this.current = null;
    this.script = null;
    this.wayBack = null;
    this.own = null;
    this.returned = this.balls = null;
    this.linked = this.settled = this.waiting = this.beside = this.dropped = false;
    this.inbox = Duel.empty();
  }

  /** Se cierra la sesión: un combate a medias vuelve a antes. */
  dispose(): void {
    if (this.contest) {
      this.contest.exp = false; // repartirla pide más fotogramas, y ya no hay
      this.giveUp();
    }
    if (this.state !== 'idle' && this.state !== 'challenged' && this.state !== 'solo' && !this.settled) this.partnerGone();
    if (this.program && this.held()) this.set({ release: 1 });
  }

  // ---- La partida y el combate

  private held = (): boolean => !!this.program && this.word('held') !== 0;

  /** Lo manda el otro: un número fuera de la tabla haría que el juego leyera lo que no es. */
  private canLoad({ trainers, wild }: DuoChallenge): boolean {
    if (wild) return trainers.length === 0 && wild.species.every((id) => internalSpecies3(id) !== null);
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
  /** Los huecos de los que pueden luchar. */
  private able = ({ raw, count }: Team): number[] => Array.from({ length: count }, (_, i) => i).filter((i) => canFight(slotOf(raw, i)));
  /** Los de los que luchan en pareja: los tres primeros que pueden. */
  private fighters = (team: Team): number[] => this.able(team).slice(0, EACH);

  private flag = (id: number): boolean => {
    const at = inBlock(this.game, this.game.version.saveBlock1, layout.items.flags.at + (id >> 3), 1);
    return at !== null && ((at.getUint8(0) >> (id & 7)) & 1) === 1;
  };
  private trainerId(): number {
    const { profile } = layout.story;
    return inBlock(this.game, this.game.version.saveBlock2, profile.trainerId, 4)?.getUint32(0, true) ?? 0;
  }
  private owner = () => ({ id: this.trainerId(), language: LANGUAGE[this.game.version.language] ?? LANGUAGE.en });
  private moneyKey = (): number => inBlock(this.game, this.game.version.saveBlock2, layout.story.profile.key, 4)?.getUint32(0, true) ?? 0;
  private money = (): number => ((inBlock(this.game, this.game.version.saveBlock1, MONEY.at, 4)?.getUint32(0, true) ?? 0) ^ this.moneyKey()) >>> 0;
  /** El premio, al del compañero, que su juego no lo ha contado; o una apuesta. */
  private pay(amount: number): void {
    this.write(this.u32(this.game.version.saveBlock1) + MONEY.at, words(Math.max(0, Math.min(MONEY.most, this.money() + amount)) ^ this.moneyKey()));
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
  /** O hasta que se ha capturado a uno. */
  private *untilKept(): Script {
    while (!this.word('kept') && !(this.word('caught') && this.word('catch'))) {
      this.set({ keep: PATIENCE });
      // Sin nuestro código en marcha es que se ha cargado un estado de antes.
      if (!inBattle(this.game)) throw new GaveUp();
      yield;
    }
    this.set({ keep: PATIENCE });
  }

  /** Llama a una función del juego mientras el combate está retenido, o en el mapa si es de un reto que se ha cortado. */
  private *call(func: number, args: readonly number[]): Script {
    if (this.contest?.closing) {
      // Ya en el mapa, por el mismo buzón que los amigos.
      if (!this.deps.code.start({ func, args })) throw new GaveUp();
      yield* this.until(() => (this.deps.code.running() ? null : true), CALL_MS);
      return;
    }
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
