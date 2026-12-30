// Un combate en pareja en Blanco y Negro, contra entrenadores (ADR 0038) o salvajes (ADR 0050), o entre dos jugadores (ADR 0058): pone el código en el juego,
// retiene el combate, lo convierte en uno de dos consolas contra dos rivales y deja cada partida con lo suyo. Los pasos van en guiones
// (generadores) que avanzan un poco en cada fotograma: cada llamada a una función del juego tarda al menos uno en volver.
import { type Memory, type MemoryPiece, type Unavailable, unavailable } from '@ss-link/core';
import {
  type BattleOptions,
  type BattleResult,
  decodePartyPk5,
  type DuoBattle,
  type DuoChallenge,
  type DuoMove,
  type DuoOutcome,
  type DuoPacket,
  type DuoPhase,
  type DuoSettings,
  type DuoWild,
  editPartyPk5,
  fromWire,
  MON_AT,
  parseWirePokemon,
  type PartyMon,
  PK5_PARTY_SIZE,
  type PlayerBattle,
  type Previous,
  spareFor,
  toWire,
  type TrainerTeam,
  type WirePokemon,
} from '@ss-link/family-pokemon';
import { CALLER_SIZE, freeMemory, inRam } from '@ss-link/system-nds';
import { BLOCK_SIZE as EXP_SIZE } from '../exp/code';
import type { PairHook } from '../exp/exp';
import { program as game } from '../game';
import { LEAGUE } from '../games/bw/league';
import type { Field as MapField } from '../overworld/field';
import { ROOM_SIZE } from '../overworld/room';
import { BOSSES, extrasFor } from './difficulty';
import type { DuoCode } from './functions';
import { aheadOf, type Progress, seatOf } from './league';
import {
  BLOCK_SIZE,
  buildProgram,
  type Field,
  LOG_ENTRY,
  LOG_MAX,
  MARK,
  MAX_ARGS,
  PATIENCE,
  PHASE,
  type Program,
  QUEUE_SIZE,
  ROW,
  STAMP_AT,
  SYNC,
} from './program';
import { isSpecies } from '../species';
import { LOADED, TABLE } from '../wild/table';
import { secondWild } from './wild';
import {
  caughtPacket,
  type End,
  endPacket,
  fitsVersus,
  type Gain,
  type Hello,
  helloPacket,
  isOrder,
  isSafe,
  OURS,
  PARTY_SIZE,
  prizePacket,
  readEnd,
  readHello,
  readOut,
  readPrize,
  readScore,
  readSpent,
  readSync,
  scorePacket,
  spentPacket,
  sumGains,
  syncPacket,
  takeIn,
  targetOf,
} from './wire';
import type { Texts } from '../texts';

/** Cuánto espera el compañero a que su mapa quede libre. */
const JOIN_MS = 60_000;
/** Cuánto puede tardar el juego en hacer algo que se le pide, y cuánto el otro en contestar antes de empezar. */
const CALL_MS = 10_000;
const HELLO_MS = 30_000;
/** Lo que espera el compañero a que acabe también el juego del retado. Si la pareja se va, lo dice `partnerGone`. */
const END_MS = 10 * 60_000;
/** Cada cuánto se mira si queda alguien que pueda luchar: descifrar el equipo cuesta. */
const CHECK_MS = 1000;
/** Con un reto ya decidido y el otro fuera, lo que se espera al final de este juego antes de volver al mapa sin él. */
const CLOSE_MS = 30_000;
/** Cuánto vale la cuenta de los que pueden luchar: la pide el panel varias veces en cada fotograma. */
const COUNT_MS = 250;
/** Si el código no late en este tiempo, con el mapa en marcha, es que ya no está. */
const SILENCE_MS = 3000;

/** De la preparación de un combate. */
const SETUP = {
  type: 0x00,
  rule: 0x04,
  scene: 0x08,
  sceneSize: 16,
  music: 0x18,
  musicSize: 4,
  parties: 0x24,
  trainers: 0x48,
  bag: 0x60,
  prize: 0x88,
  result: 0x8c,
  caughtSlot: 0x90,
};
/** La clase de combate: uno de salvajes. */
const WILD_TYPE = 0;
/** Contra un entrenador: tras él, el juego copia el equipo a la partida. Tras uno por conexión, no. */
const TRAINER_TYPE = 1;
/** Cuántos luchan a la vez por lado: 1, 2, 3, o 3 en rotación. */
const RULE = { single: 0, double: 1 };
const RESULT = { none: 0, won: 1, lost: 2, fled: 3, caught: 5 };
/** En un reto, donde el juego distingue el empate; huye este jugador (`fled`) o el otro. */
const VERSUS = { draw: 2, theyFled: 4 };
/** La música de un reto y la de ganarlo: las que pone el juego en sus combates entre consolas. */
const VERSUS_MUSIC = Uint8Array.of(0x6b, 0x04, 0x7d, 0x04);
/** Lo que se puede apostar: lo que admite el canal de los retos (ADR 0059). Y lo que cabe en la cartera del juego. */
const MONEY = { wager: 999_999, most: 9_999_999 };
/** Un evento: el que lo ha abierto, su función, su paso y sus datos; y en los de un combate, si al perder decide el guion. */
const EVENT = { parent: 0x00, func: 0x04, step: 0x08, data: 0x0c };
const EVENT_DATA = { setup: 0x08, scripted: 0x14, staysOnLoss: 0x18, keepsSetup: 0x20 };
/** Los del evento de un salvaje: si es de un guion, y cómo entra. */
const WILD_DATA = { setup: 0x04, scripted: 0x08, transition: 0x0c };
const BATTLE_STEP = 4;
/** De la pantalla en marcha, sus datos: en un combate, su módulo. */
const SCREEN_DATA = 0x14;
/** En el módulo del combate: su preparación, de quién es cada puesto, el premio sin lo que lo multiplica, cuántos participan y cuántos son entrenadores del juego. */
const MODULE = { setup: 0x00, seats: 0x428, prize: 0x430, players: 0x46b, trainers: 0x471 };
const FOUR_SEATS = [0, 1, 2, 3];
/** El puesto del compañero. */
const PARTNER_SEAT = 2;
/** El dato de la forma, para la función que los cambia. */
const FORM_DATA = 0x6f;
/** De los Pokémon de más: 15 en cada IV, y de dónde salen sus PID. */
const EXTRA = { ivs: 0x1ef7bdef, pid: 0x40000000 };
/** El montón en el que el juego crea sus combates. */
const HEAP = 4;
const PARTY = { max: 6, count: 4, mons: 8 };
const TRAINER = { id: 0x00, ai: 0x08 };
/** En `ai`: elige pensando en un combate doble. Lo llevan los entrenadores de dobles del juego; sin ello, ataca también a su compañero. */
const DOUBLES_AI = 0x80;
const MAX_LEVEL = 100;
const EVS = { each: 255, all: 510 };
/** Lo que contesta la función que enseña el siguiente movimiento de un nivel: 0, no hay más; con ese bit, no le cabe. */
const NO_ROOM = 0x8000;
const KNOWN = 0xfffe;
/** Lo que se pierde al caer, por cada nivel del más fuerte, según las medallas. */
const LOSS = [8, 16, 24, 36, 48, 64, 80, 100, 120];

export interface DuelDeps {
  memory: Memory;
  region: string;
  texts: Texts;
  /** El puntero a los datos del juego en marcha. */
  gamePointer: number;
  field(): MapField | null;
  /** La copia de la partida, o null si no la hay. */
  save(): number | null;
  /** Sus medallas, un bit cada una. */
  badges(): number | null;
  /** Las funciones del juego, de la ROM. Null si no están todas. */
  code(): Promise<{ code: DuoCode; original(piece: MemoryPiece): MemoryPiece } | null>;
  teams(): Promise<readonly (TrainerTeam | null)[] | null>;
  names(): Promise<readonly string[] | null>;
  /** De quién evoluciona cada especie, para los Pokémon de más de los jefes. */
  previous(): Promise<Previous | null>;
  /** El reparto y el tope de esta partida (`exp/`). */
  exp: { inPair(hook: PairHook | null): void; mine(): { share: number; cap: number }; dataAt(): number | null; missing(): boolean };
  /** Al andar no sale ningún salvaje (ADR 0065): tampoco los de la pareja. */
  noWild?(): boolean;
  now?: () => number;
  random?: () => number;
}

type Script = Generator<void, void>;
/** Un reto entre jugadores, desde que se reserva el mapa hasta que se liquida. */
interface Contest extends BattleOptions {
  /** El equipo de la partida, tal como estaba al reservar. */
  before: Uint8Array;
  prepared: boolean;
  started: boolean;
  /** Lo que lleva ganado cada uno del equipo, y cuántos caídos se han contado ya. */
  gains: Gain[];
  counted: number;
  /** El resultado de este lado, cuando el lado 0 ya lo sabe. */
  result: BattleResult | null;
  /** Desde cuándo falta el otro, con el combate ya decidido. */
  leftAt: number | null;
  /** Ha vuelto a antes del combate, y se está repartiendo lo ganado. */
  closing: boolean;
}
const OPPOSITE = { won: 'lost', lost: 'won', draw: 'draw' } as const;
class GaveUp extends Error {}

const word = (value: number) => new Uint8Array(Uint32Array.of(value >>> 0).buffer);

/** Dónde va nuestro bloque: al final de la memoria libre, delante de lo de la experiencia. */
export function blockAt(u32: (address: number) => number): number | null {
  const free = freeMemory(u32, game.map);
  const base = ((free?.to ?? 0) - CALLER_SIZE - ROOM_SIZE - EXP_SIZE - 0x10 - BLOCK_SIZE) & ~0xf;
  return free && base >= free.from ? base : null;
}

export class Duel implements DuoBattle {
  private readonly now: () => number;
  private rom:
    | { code: DuoCode; original(piece: MemoryPiece): MemoryPiece; teams: readonly (TrainerTeam | null)[]; names: readonly string[]; previous: Previous }
    | 'reading'
    | 'none'
    | null = null;
  private program: Program | null = null;
  private started = false;
  private heard = { beats: 0, at: -Infinity };
  private partner = false;
  private nearWild = false;
  /** El segundo de los salvajes retenidos, y el que ha capturado el compañero. */
  private second: { species: number; level: number; form: number } | null = null;
  private caughtMon: Uint8Array | null = null;
  /** Quién ha lanzado la última Ball; y, en el juego del compañero, las suyas que aún no se han gastado. */
  private thrower = 0;
  private spent: number[] = [];
  private checked = { at: -Infinity, able: false };

  /** `solo`: a solas, pero antes se le ponen los ajustes. */
  private state: DuoPhase | 'solo' = 'idle';
  private solo: DuoSettings | null = null;
  private current: DuoChallenge | null = null;
  private script: Script | null = null;
  private side: 0 | 1 = 0;
  private inbox: DuoPacket[] = [];
  private outbox: DuoPacket[] = [];
  private hello: Hello | null = null;
  private end: End | null = null;
  /** Hasta dónde ha llegado cada juego, y lo último que ha dicho este. */
  private synced: [number, number] = [0, 0];
  private reached = 0;
  /** Solo hay un entrenador enfrente. */
  private oneFoe = false;
  /** El combate ya ha repartido los puestos, y se le puede entregar lo que llega. */
  private seated = false;
  /** El premio que tiene que dar el combate, si aquí se ha subido a los rivales y ya lo ha dicho el compañero. */
  private raised = false;
  private prize: number | null = null;
  private asked = 0;
  /** Las funciones de la conexión del juego están cambiadas. */
  private linked = false;
  /** El combate ya se ha decidido: que el otro se vaya no cambia nada. */
  private settled = false;
  /** El momento de antes del combate: si alguien se va, se vuelve a él. */
  private wayBack: { back(): boolean } | null = null;
  private lost = false;
  private ended: DuoOutcome | null = null;
  private readonly toLearn: DuoMove[] = [];
  /** Lo que queda por hacer con el mapa libre. */
  private readonly chores: (() => Script)[] = [];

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
      this.load();
      const save = this.deps.save();
      if (this.now() - this.counted.at >= COUNT_MS) this.counted = { at: this.now(), fighters: this.fighters() };
      const { fighters } = this.counted;
      const never = this.rom === 'none' || this.deps.exp.missing();
      const free =
        save !== null &&
        fighters > 0 &&
        this.program !== null &&
        this.started &&
        !this.contest &&
        !this.script &&
        this.phase() === 'idle' &&
        this.box('phase') === PHASE.idle &&
        this.deps.field()?.busy === false;
      return {
        rules: game.story.id,
        format: 'pk5',
        money: Math.min(this.money(), MONEY.wager),
        fighters,
        busy: never ? this.deps.texts.noVersus : free ? null : this.deps.texts.battleBusy,
      };
    },
    reserve: () => {
      const save = this.deps.save();
      if (this.player.status().busy !== null || save === null) return null;
      const before = this.read(save + game.save.party, PARTY_SIZE)?.slice();
      if (!before) return null;
      const team = rawMons(before).map((raw) => toWire(raw, 'pk5'));
      if (team.length === 0 || !team.every((mon) => parseWirePokemon(mon))) return null;
      this.versusResult = null;
      this.contest = {
        wager: 0,
        exp: false,
        double: false,
        before,
        prepared: false,
        started: false,
        gains: Array.from({ length: PARTY.max }, () => NOTHING),
        counted: 0,
        result: null,
        leftAt: null,
        closing: false,
      };
      for (const field of ['armed', 'armedWild'] as const) this.box(field, 0);
      this.begin('joining', 0, this.asRival());
      this.advance(this.script!);
      return this.contest ? team : null;
    },
    prepare: (side, { wager, exp, double }, rival) => {
      const { contest } = this;
      const needed = double ? 2 : 1;
      if (!contest || contest.prepared || !Number.isInteger(wager) || wager < 0 || wager > Math.min(this.money(), MONEY.wager)) return false;
      if (this.fighters() < needed || rival.length > PARTY.max || rival.filter(canFight).length < needed || !rival.every((mon) => rivalMon(mon))) return false;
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
      return this.play();
    },
    surrender: () => this.depart('lost'),
    opponentLeft: () => this.depart('won'),
    outcome: () => this.versusResult,
  };

  constructor(private readonly deps: DuelDeps) {
    this.now = deps.now ?? (() => Date.now());
  }

  // ---- Lo que ve la aplicación

  available(): true | Unavailable {
    if (this.rom === 'none' || this.deps.exp.missing()) return unavailable(this.deps.texts.noDuo);
    if (this.deps.save() === null) return unavailable(this.deps.texts.noSave);
    if (!this.team().some((m) => m && !m.egg && m.hp > 0)) return unavailable(this.deps.texts.noneAble);
    return true;
  }

  expect(partner: boolean, wild = false): void {
    this.partner = partner;
    this.nearWild = partner && wild;
    if (partner) this.load();
  }

  soloSettings(settings: DuoSettings | null): void {
    this.solo = settings;
    if (this.soloActive()) this.load();
  }

  /** Si los ajustes a solas cambian algo: solo entonces se retienen los combates sin pareja. */
  private soloActive = (): boolean => this.solo !== null && (this.solo.difficulty !== 'Normal' || this.solo.bosses !== null || this.solo.trainers !== null);

  phase = (): DuoPhase => (this.state === 'solo' ? 'fighting' : this.state === 'idle' && this.inBattle() ? 'busy' : this.state);
  challenge = (): DuoChallenge | null => (this.state === 'challenged' ? this.current : null);
  /** Aquí nadie sigue sin el otro: se vuelve a antes del combate. */
  alone = (): boolean => false;
  moves = (): readonly DuoMove[] => this.toLearn;

  outcome(): DuoOutcome | null {
    const out = this.ended;
    this.ended = null;
    return out;
  }

  fighterLevel(): number | undefined {
    return Math.max(0, ...this.team().map((m) => (m && !m.egg ? m.level : 0))) || undefined;
  }

  fightAlone(): void {
    if (this.state !== 'challenged') return;
    if (this.soloActive() && this.held() && !this.current?.wild) return this.toughen();
    this.box('phase', PHASE.alone);
    this.reset();
  }

  private toughen(): void {
    this.state = 'solo';
    this.script = this.asAlone(this.solo!);
  }

  fightTogether(settings?: DuoSettings, partnerLevel?: number): void {
    if (this.state !== 'challenged' || !this.held()) return;
    this.begin('fighting', 0, this.asChallenged(settings, partnerLevel));
  }

  /** Los dos ante el mismo miembro de la Liga (ADR 0057): decide el juego de la pareja, y este lucha desde su propio combate. */
  fightBeside(lead: DuoChallenge): void {
    if (this.state !== 'challenged' || !this.held() || !this.canLoad(lead)) return;
    this.current = lead;
    this.begin('joining', 1, this.asBeside());
  }

  ahead(): string[] {
    const progress = this.progress();
    return progress ? aheadOf(LEAGUE, progress) : [];
  }

  /** Cómo va la partida en la Liga, o null si no la hay. */
  private progress(): Progress | null {
    const [save, live] = [this.deps.save(), this.u32(this.deps.gamePointer)];
    if (save === null || !inRam(live)) return null;
    const { at, first } = game.story.vars;
    return {
      map: this.u32(live + game.location),
      busy: this.deps.field()?.busy !== false,
      flag: (id) => ((this.u32(save + game.save.flags + (id >> 5) * 4) >>> (id & 31)) & 1) === 1,
      variable: (id) => this.u16(save + at + 2 * (id - first)),
    };
  }

  /** Lo manda el otro: un número fuera de la tabla haría que el juego leyera fuera de su archivo. */
  private canLoad({ wild, trainers }: DuoChallenge): boolean {
    const teams = typeof this.rom === 'object' ? this.rom?.teams : null;
    if (wild) return !!teams && trainers.length === 0 && wild.species.length === 2 && wild.species.every(isSpecies);
    return !!teams && trainers.length >= 1 && trainers.length <= 2 && trainers.every((t) => (teams[t]?.mons.length ?? 0) > 0);
  }

  join(challenge: DuoChallenge): void {
    if (this.state !== 'idle' || this.available() !== true || this.inBattle() || !this.canLoad(challenge)) return;
    this.current = challenge;
    this.begin('joining', 1, this.asPartner());
  }

  /** Si puede unirse ya a dos salvajes de la pareja: no hay espera, así que el mapa tiene que estar libre ahora. */
  wildReady(): boolean {
    const save = this.deps.save();
    if (save === null || !this.program || !this.started || !this.checked.able || this.phase() !== 'idle' || this.deps.field()?.busy !== false) return false;
    // Con un Repelente, a solas.
    return !this.deps.noWild?.() && this.read(save + game.save.repel, 1)?.[0] === 0;
  }

  /** Anular los salvajes que esperan, sin combate: la pareja ha encontrado los suyos a la vez. */
  drop(): void {
    if (this.state !== 'challenged' || !this.current?.wild) return;
    this.box('phase', PHASE.drop);
    this.reset();
  }

  cancel(): void {
    if (this.contest || this.state !== 'joining') return;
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

  learn(pid: number, move: number, instead: number | null): void {
    const i = this.toLearn.findIndex((m) => m.pid === pid && m.move === move);
    if (i < 0) return;
    this.toLearn.splice(i, 1);
    if (instead === null || instead < 0 || instead > 3) return;
    this.chores.push(() => this.teach(pid, move, instead));
    for (const other of this.toLearn) if (other.pid === pid) other.knows = other.knows.with(instead, move);
  }

  exchange(received: readonly DuoPacket[]): DuoPacket[] {
    if (this.undoing) this.rollback(this.undoing.result);
    if (this.contest) {
      // Reservado, el mapa espera quieto. Desde que empieza lo lleva `player`, que es quien manda los paquetes.
      if (!this.contest.started) this.play();
      return [];
    }
    if (this.lost) this.giveUp();
    if (this.state === 'fighting' && !this.settled) {
      if (received.every(isSafe)) this.receive(received);
      else this.partnerGone();
    }
    this.keepAlive();
    if (!this.program || !this.started) return [];
    if (this.now() - this.checked.at >= CHECK_MS) this.checked = { at: this.now(), able: this.available() === true };
    const free = this.state === 'idle' && this.checked.able;
    this.box('armed', free && (this.partner || this.soloActive()) ? 1 : 0);
    this.box('armedWild', free && this.nearWild ? 1 : 0);
    if (this.box('phase') === PHASE.held || this.box('settling')) this.box('patience', PATIENCE);
    // Un estado cargado mientras se esperaba a la pareja: el combate retenido ya no está, y el reto no vale.
    if ((this.state === 'challenged' || this.state === 'solo') && !this.held()) this.reset();
    if (this.state === 'idle' && this.box('phase') === PHASE.held) this.hold();
    // Y uno de mitad de un combate deja puesto un paso que ya no lleva nadie. Uno anulado lo recoge su evento, si sigue ahí.
    else if (this.state === 'idle' && this.box('phase') >= PHASE.fight && !(this.box('phase') === PHASE.drop && this.deps.field()?.busy))
      this.box('phase', PHASE.idle);
    if (!this.script && this.chores.length > 0 && this.state === 'idle' && this.deps.field()?.busy === false) this.script = this.chores.shift()!();
    if (this.script) this.advance(this.script);
    this.link();
    return this.outbox.splice(0);
  }

  /** Lo que va y viene entre el juego y la conexión. */
  private link(): void {
    if (!this.linked) return;
    this.collect();
    this.follow();
    this.keepPrize();
    this.deliver();
  }

  // ---- Los retos entre jugadores

  /** Un fotograma de un reto. */
  private play(): DuoPacket[] {
    this.keepAlive();
    if (!this.contest || !this.program || !this.started) return [];
    if (this.box('phase') === PHASE.held || this.box('settling')) this.box('patience', PATIENCE);
    if (this.script) this.advance(this.script);
    this.link();
    return this.outbox.splice(0);
  }

  private money(): number {
    const save = this.deps.save();
    return save === null ? 0 : this.u32(save + game.save.money);
  }
  private fighters = (): number => this.team().filter((m) => m && !m.egg && m.hp > 0).length;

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
    if (this.linked) this.tally();
    if (this.wayBack && !this.wayBack.back()) {
      this.undoing = { result }; // se vuelve a probar en el siguiente fotograma
      return;
    }
    this.undoing = this.wayBack = this.script = null;
    this.linked = false;
    this.outbox = [];
    this.deps.exp.inPair(null);
    if (this.program) {
      this.started = true;
      this.heard = { beats: this.box('beats'), at: this.now() };
      this.box('phase', PHASE.idle);
      this.box('versus', 0);
    }
    if (!contest.exp || result === null || result === 'draw' || !contest.gains.some(({ exp }) => exp > 0)) return this.settle(result);
    contest.closing = true;
    contest.result = result;
    this.script = this.recover(contest, result);
  }

  /**
   * Lo ganado, sobre el equipo de la partida. El mapa está libre: se reparte en una copia, donde iba la cola de salida, y se cambia de
   * golpe si el jugador no ha tocado el equipo entre medias.
   */
  private *recover({ before, gains }: Contest, result: BattleResult): Script {
    const [save, copy] = [this.deps.save(), this.program!.out + PARTY.mons];
    try {
      if (save === null) throw new GaveUp();
      const at = save + game.save.party;
      const pids = rawMons(before).map(pidOf);
      for (;;) {
        const now = this.read(at, PARTY_SIZE)!.slice();
        this.write(copy, now);
        yield* this.pay(
          copy,
          rawMons(now).map((raw) => gains[pids.indexOf(pidOf(raw))] ?? NOTHING),
          [],
        );
        if (same(this.read(at, PARTY_SIZE), now)) {
          this.write(at, this.read(copy, PARTY_SIZE)!.slice());
          break;
        }
        yield;
      }
    } catch (err) {
      if (!(err instanceof GaveUp)) throw err;
    }
    this.write(copy, new Uint8Array(PARTY_SIZE));
    this.settle(result);
  }

  /** La apuesta cambia de manos aquí, y solo aquí. */
  private settle(result: BattleResult | null): void {
    const { wager, started } = this.contest!;
    const save = this.deps.save();
    if (started && wager && save !== null && (result === 'won' || result === 'lost')) {
      this.w32(save + game.save.money, Math.max(0, Math.min(MONEY.most, this.money() + (result === 'won' ? wager : -wager))));
    }
    this.contest = null;
    this.versusResult = result;
    this.counted.at = -Infinity;
    this.reset();
  }

  /** En el lado 0, lo que lleva ganado cada uno. Lo del otro se le va diciendo: si se corta, no lo pierde. */
  private tally(): void {
    const { contest } = this;
    const logged = this.box('logged');
    if (this.side !== 0 || !contest?.exp || logged === contest.counted || this.box('phase') !== PHASE.fight) return;
    contest.counted = logged;
    contest.gains = this.gainsOf(0);
    this.outbox.push(scorePacket({ result: null, gains: this.gainsOf(1) }));
  }
  private gainsOf = (who: 0 | 1 | 2): Gain[] => sumGains(this.read(this.program!.log, LOG_MAX * LOG_ENTRY)!, this.box('logged'), who, LOG_ENTRY, ROW);

  private *asRival(): Script {
    const contest = this.contest!;
    yield* this.takeMap();
    while (!contest.started) yield;
    this.outbox.push(helloPacket(this.side, { ...this.deps.exp.mine(), scene: NO_SCENE }));
    const theirs = yield* this.until(() => this.hello);
    const setup = this.box('setup');
    this.clearLink();
    yield* this.call(this.code().emptySetup, [setup]);
    yield* this.fillVersus(setup, contest.double);
    yield* this.call(this.code().recorder, [setup, HEAP]);
    this.write(setup + SETUP.music, VERSUS_MUSIC);
    this.arm(theirs);
    yield* this.untilSettled(contest, setup);
  }

  /** La preparación de un combate de dos consolas, una contra otra. */
  private *fillVersus(setup: number, double: boolean): Script {
    const data = this.u32(this.u32(this.deps.gamePointer) + game.data);
    yield* this.call(this.code().fillVersus, [setup, data, double ? RULE.double : RULE.single, 0, this.program!.handle, 1, this.side, HEAP]);
  }

  private *untilSettled(contest: Contest, setup: number): Script {
    const program = this.program!;
    const site = this.ready().original(program.gains);
    while (this.box('settling') === 0) {
      if (this.box('phase') !== PHASE.fight) throw new GaveUp(); // se ha cargado un estado de antes
      if (contest.leftAt !== null && this.now() - contest.leftAt > CLOSE_MS) throw new GaveUp(); // ya no puede acabar sin el otro
      if (contest.exp) {
        this.deps.exp.inPair({ site: { at: site.address, game: site.bytes }, jump: program.gains });
        this.patchLoaded(program.versusExp);
        this.tally();
      }
      yield;
    }
    if (this.side === 0) {
      this.tally();
      contest.result = resultOf(this.u32(setup + SETUP.result));
      this.outbox.push(scorePacket({ result: OPPOSITE[contest.result], gains: contest.exp ? this.gainsOf(1) : [] }));
    }
    // Las dos copias del combate pueden separarse: vale la del lado 0.
    const result = yield* this.until(() => contest.result, END_MS);
    this.deps.exp.inPair(null);
    if (contest.exp) yield* this.award(contest, setup, result);
    this.unlink();
    yield* this.untilOver();
    while (this.deps.field()?.busy !== false) yield;
    this.box('versus', 0);
    const save = this.deps.save();
    if (!contest.exp && save !== null && !same(this.read(save + game.save.party, PARTY_SIZE), contest.before))
      this.write(save + game.save.party, contest.before);
    this.settle(result);
  }

  /**
   * Lo ganado va sobre el equipo de antes, como si no hubiera habido combate. El juego solo lo copia a la partida tras uno de
   * entrenador, y solo mira quién evoluciona si no se pierde: con «ha huido» no cuenta nada más.
   */
  private *award({ before, gains }: Contest, setup: number, result: BattleResult): Script {
    const party = this.u32(setup + SETUP.parties);
    this.write(party, before);
    try {
      yield* this.pay(party, gains, []);
    } catch (err) {
      if (!(err instanceof GaveUp)) throw err;
    }
    this.w32(setup + SETUP.type, TRAINER_TYPE);
    this.w32(setup + SETUP.result, result === 'won' ? RESULT.fled : RESULT.none);
    this.w32(setup + SETUP.prize, 0);
  }

  // ---- Los paquetes

  private receive(packets: readonly DuoPacket[]): void {
    for (const p of packets) {
      if (isOrder(p.type)) {
        const target = targetOf(p.type);
        if (target === null || target === this.side) this.inbox.push(p);
      } else if (p.type === OURS.sync) {
        this.synced[p.from] = readSync(p.data);
        // Aquí, y no al final: detrás puede venir ya el siguiente punto del otro.
        if (this.synced[0] === this.synced[1]) this.reached = this.synced[0];
      } else if (p.type === OURS.hello && p.from !== this.side) this.hello = readHello(p.data);
      else if (p.type === OURS.score && this.side === 1 && this.contest) {
        const { result, gains } = readScore(p.data);
        this.contest.gains = gains;
        this.contest.result ??= result;
      } else if (p.type === OURS.prize) this.prize = readPrize(p.data);
      else if (p.type === OURS.caught && this.side === 1) this.caughtMon = p.data;
      else if (p.type === OURS.spent && this.side === 1) this.spent.push(readSpent(p.data));
      else if (p.type === OURS.end && this.side === 1) this.end = readEnd(p.data);
    }
  }

  private collect(): void {
    const { out } = this.program!;
    const [used, read] = [this.u32(out), this.box('read')];
    if (used <= read || used > QUEUE_SIZE) return;
    const packets = readOut(this.read(out + 4 + read, used - read) ?? new Uint8Array(), this.side);
    this.box('read', used);
    this.outbox.push(...(packets ?? []));
  }

  /** Los puntos en los que un juego espera al otro. */
  private follow(): void {
    const { handle } = this.program!;
    const asked = this.u16(handle + SYNC.asked);
    if (asked !== this.asked) this.outbox.push(syncPacket(this.side, (this.asked = asked)));
    const { reached } = this;
    if (reached !== 0 && this.u16(handle + SYNC.reached) !== reached) this.write(handle + SYNC.reached, Uint8Array.of(reached & 0xff, reached >> 8));
  }

  private deliver(): void {
    const { in: queue } = this.program!;
    if (!this.listening() || !this.sit() || this.inbox.length === 0 || this.u32(queue) !== 0) return;
    const bytes = takeIn(this.inbox, QUEUE_SIZE);
    this.write(queue + 4, bytes);
    this.w32(queue, bytes.length);
  }

  /** El combate está cargado y ya tiene dónde dejar lo que llega. */
  private listening(): boolean {
    const { orders, battleNet } = this.code();
    const event = this.box('event');
    return (
      this.u32(event + EVENT.step) === BATTLE_STEP &&
      this.box('settling') === 0 &&
      inRam(this.u32(battleNet)) &&
      (this.u32(orders) & 1) === 1 &&
      inRam(this.u32(orders))
    );
  }

  // ---- El código dentro del juego

  /** Lo que hace falta de la ROM: una vez. */
  private load(): void {
    if (this.rom) return;
    this.rom = 'reading';
    Promise.all([this.deps.code(), this.deps.teams(), this.deps.names(), this.deps.previous()]).then(
      ([code, teams, names, previous]) => (this.rom = code && teams && names && previous ? { ...code, teams, names, previous } : 'none'),
      () => (this.rom = 'none'),
    );
  }

  /** Lo pone si hace falta, con el mapa libre, y comprueba que sigue ahí: un estado guardado puede no traerlo. */
  private keepAlive(): void {
    const { rom } = this;
    if (!rom || typeof rom !== 'object') return;
    const field = this.deps.field();
    if (this.program && this.started && this.u32(this.program.base) === MARK && this.u32(this.program.base + STAMP_AT) === this.program.stamp) {
      const beats = this.box('beats');
      if (beats !== this.heard.beats) this.heard = { beats, at: this.now() };
      if (this.now() - this.heard.at < SILENCE_MS || !field) return field ? this.watchEvents() : undefined;
    }
    // No está (aún, o porque se ha cargado un estado de antes): lo que hubiera en marcha, tampoco.
    this.started = false;
    if (this.contest?.closing) return this.settle(this.contest.result); // lo decidido se paga, aunque el reparto se pierda
    if (this.contest) return this.rollback(this.contest.result ?? (this.contest.started ? 'draw' : null));
    if (this.state !== 'idle') {
      this.linked = false;
      if (this.state === 'solo') this.reset();
      else this.finish('void');
    }
    if (!field || field.busy || !(this.partner || this.versus || this.soloActive())) return;
    this.program = this.install(rom.code);
    if (!this.program) return;
    this.started = true;
    this.heard = { beats: this.box('beats'), at: this.now() };
    this.watchEvents();
  }

  /** Las funciones de los eventos de combate están en un trozo que el juego vuelve a cargar con el mapa. */
  private watchEvents(): void {
    const { event, wild } = this.code();
    const pieces = this.program!.events.filter(({ address }) => [event, wild].some(({ at, func }) => at === address && this.u32(at) === func));
    if (pieces.length) this.deps.memory.writeCode(this.deps.region, pieces);
  }

  private install(code: DuoCode): Program | null {
    const [base, data] = [blockAt(this.u32), this.deps.exp.dataAt()];
    if (base === null || data === null) return null;
    const now = this.read(base, BLOCK_SIZE);
    if (!now || (this.u32(base) !== MARK && now.some((b) => b !== 0))) return null;
    const program = buildProgram(code, base, data);
    const [head, body] = program.pieces;
    // Lo que no es el código, siempre a cero: puede venir de un estado guardado en mitad de un combate.
    this.write(head.address + head.bytes.length, new Uint8Array(body.address - head.address - head.bytes.length));
    return this.deps.memory.writeCode(this.deps.region, [...program.pieces, program.loop]) ? program : null;
  }

  // ---- Los guiones

  private begin(state: 'joining' | 'fighting', side: 0 | 1, script: Script): void {
    this.state = state;
    this.side = side;
    this.inbox = [];
    this.outbox = [];
    this.hello = this.end = null;
    this.caughtMon = null;
    this.thrower = 0;
    this.spent = [];
    this.synced = [0, 0];
    this.asked = this.reached = 0;
    this.settled = this.seated = this.raised = false;
    this.prize = null;
    this.script = script;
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
   * Se vuelve al momento de antes: quien se unió, a su mapa; quien tenía su combate retenido, a tenerlo, y lo pelea a solas. Si aún
   * no se había llegado a ese momento, no hay nada que deshacer.
   */
  private giveUp(): void {
    if (this.contest) return this.rollback(this.contest.result ?? (this.contest.started ? 'draw' : null));
    if (this.wayBack && !this.wayBack.back()) {
      this.lost = true; // se vuelve a probar en el siguiente fotograma
      return;
    }
    this.lost = false;
    this.linked = false;
    const { current } = this;
    const waiting = this.held();
    if (this.program && !(waiting && this.soloActive())) this.box('phase', waiting ? PHASE.alone : PHASE.idle);
    this.finish('void');
    if (!waiting || !this.soloActive()) return;
    this.current = current;
    this.toughen();
  }

  /** Un entrenador ha retado al jugador, y el combate espera. */
  private hold(): void {
    const setup = this.box('setup');
    if (this.box('wild')) return this.holdWild(setup);
    const trainers = this.trainersOf(setup);
    const { teams, names } = this.ready();
    // En un triple o en un rotatorio no hay sitio para otro jugador. Y los que el juego deja perder, los primeros, son de uno.
    if (
      this.u32(setup + SETUP.rule) > RULE.double ||
      this.u32(this.box('data') + EVENT_DATA.staysOnLoss) !== 0 ||
      trainers.length === 0 ||
      !trainers.every((id) => teams[id]?.mons.length)
    )
      return void this.box('phase', PHASE.alone);
    const seat = seatOf(LEAGUE, trainers);
    const shared = seat && { seat, ...(this.progress()?.flag(LEAGUE.cleared) ? { cleared: true } : {}) };
    this.current = { trainers, names: trainers.map((id) => names[id] ?? ''), ...shared };
    this.state = 'challenged';
  }

  /**
   * Un salvaje ha salido, y el combate espera. A solas quedan los de un guion, los dos de la hierba oscura y los que no son de la
   * tabla de la zona: los errantes y los enjambres.
   */
  private holdWild(setup: number): void {
    const data = this.box('data');
    const at = this.u32(this.u32(this.deps.gamePointer) + game.data) + game.wildTable;
    const table = this.read(at, TABLE.size);
    const first = this.monAt(this.foeParty(setup, 0) + PARTY.mons);
    const usual = this.u32(data + WILD_DATA.scripted) === 0 && this.u32(setup + SETUP.rule) === RULE.single;
    this.second = usual && first && table && table[TABLE.place] & LOADED ? secondWild(table, first, this.deps.random ?? Math.random) : null;
    if (!first || !this.second) return void this.box('phase', PHASE.alone);
    const intro = { transition: this.u32(data + WILD_DATA.transition), music: this.u16(setup + SETUP.music) };
    this.current = { trainers: [], names: [], wild: { species: [first.species, this.second.species], ...intro } };
    this.state = 'challenged';
  }

  /**
   * A solas, con los ajustes (#119): el rival crece y sube de nivel, y sigue el combate del juego. Con acompañante, como en el
   * juego. Si algo falla, su equipo vuelve a como estaba.
   */
  private *asAlone(settings: DuoSettings): Script {
    const setup = this.box('setup');
    if (this.u32(setup + SETUP.parties + 2 * 4) === 0) {
      const foes = [1, 3].flatMap((i) => {
        const [party, id] = [this.u32(setup + SETUP.parties + i * 4), this.trainerAt(setup, i)];
        return inRam(party) && id !== 0 ? [{ party, id, was: this.read(party, PARTY_SIZE)?.slice() }] : [];
      });
      const level = this.fighterLevel();
      try {
        for (const { party, id } of foes) yield* this.grow(party, id, settings, foes.length > 1 ? 3 : 6);
        for (const { party, id } of foes) yield* this.raise(party, id, settings, level);
      } catch (err) {
        if (!(err instanceof GaveUp)) throw err;
        for (const { party, was } of foes) if (was) this.write(party, was);
      }
    }
    this.box('phase', PHASE.alone);
    this.reset();
  }

  /** Los Pokémon de más de un jefe, sin objeto, con IV medios y un PID suyo. Solo se cuentan cuando están enteros. */
  private *grow(party: number, id: number, settings: DuoSettings, capacity: 3 | 6): Script {
    const { code, teams, previous } = this.ready();
    let count = this.u32(party + PARTY.count);
    if (count !== teams[id]?.mons.length) return;
    for (const { species, level } of extrasFor(teams, previous, id, settings.difficulty, capacity)) {
      const at = party + PARTY.mons + count * PK5_PARTY_SIZE;
      yield* this.call(code.createMon, [at, species, level, 0, -1, EXTRA.ivs, EXTRA.pid + id * 8 + count, 0]);
      const mon = this.monAt(at);
      if (mon?.species !== species || mon.level !== level) throw new GaveUp();
      this.w32(party + PARTY.count, ++count);
    }
  }

  /** Sube a los que no llegan, sin cambiar de especie. Los movimientos propios de un entrenador se conservan. */
  private *raise(party: number, id: number, settings: DuoSettings, level: number | undefined): Script {
    const { code, teams } = this.ready();
    const offset = BOSSES.has(id) ? settings.bosses : settings.trainers;
    if (offset === null || level === undefined) return;
    const goal = Math.max(1, Math.min(MAX_LEVEL, level + offset));
    const own = teams[id]?.moves ? teams[id].mons.length : 0;
    for (let slot = 0; slot < Math.min(this.u32(party + PARTY.count), PARTY.max); slot++) {
      const at = party + PARTY.mons + slot * PK5_PARTY_SIZE;
      const mon = this.monAt(at);
      if (!mon) throw new GaveUp();
      if (mon.level >= goal) continue;
      const exp = yield* this.call(code.levelExp, [mon.species, mon.form, goal]);
      this.edit(at, (data) => data.setUint32(MON_AT.exp, exp, true));
      yield* this.call(code.calcStats, [at]);
      if (slot >= own) yield* this.call(code.initMoves, [at]);
    }
  }

  private *asChallenged(settings?: DuoSettings, partnerLevel?: number): Script {
    this.wayBack = this.deps.memory.checkpoint();
    if (!this.wayBack) throw new GaveUp();
    const setup = this.box('setup');
    const scene = this.sceneOf(setup);
    // Primero saluda el compañero, cuando ya puede oír: lo que le llega antes de unirse se pierde.
    const theirs = yield* this.until(() => this.hello, JOIN_MS);
    this.outbox.push(helloPacket(0, { ...this.deps.exp.mine(), scene }));
    const mine = this.fighterLevel();
    const level = mine && partnerLevel && Math.min(mine, partnerLevel);
    yield* this.convert(setup, this.trainersOf(setup), scene, theirs, settings && { settings, level: level || undefined });
    yield* this.untilBack();
  }

  private *asPartner(): Script {
    yield* this.takeMap();
    yield* this.follows();
  }

  /** Espera al mapa libre y lo deja quieto con el evento del combate, retenido. Guarda el momento de antes. */
  private *takeMap(): Script {
    const giveUpAt = this.now() + JOIN_MS;
    for (;;) {
      const field = this.deps.field();
      if (this.program && this.started && field && !field.busy) {
        this.wayBack = this.deps.memory.checkpoint();
        if (!this.wayBack) throw new GaveUp();
        if (yield* this.makeEvent(field)) break;
        if (!this.wayBack.back()) throw new GaveUp();
        this.wayBack = null;
      }
      if (this.now() > giveUpAt) throw new GaveUp();
      yield;
    }
  }

  /** El compañero que también esperaba ante ese miembro de la Liga: su propio combate, y su guion sigue con lo que pase. */
  private *asBeside(): Script {
    this.wayBack = this.deps.memory.checkpoint();
    if (!this.wayBack) throw new GaveUp();
    yield* this.follows();
  }

  /** El combate retenido del compañero pasa a ser el del retado. */
  private *follows(): Script {
    this.state = 'fighting';
    yield; // quien lleva los paquetes lo ve ahora, y prepara por dónde mandarlos
    this.outbox.push(helloPacket(1, { ...this.deps.exp.mine(), scene: new Uint8Array(SETUP.sceneSize + SETUP.musicSize) }));
    const lead = yield* this.until(() => this.hello);
    yield* this.convert(this.box('setup'), this.current!.trainers, lead.scene, lead);
    yield* this.untilBack();
  }

  /** El mismo combate que el retado, creado por el juego del compañero, y retenido. False si entre medias ha empezado otra cosa. */
  private *makeEvent(field: MapField): Generator<void, boolean> {
    const { code } = this.ready();
    const {
      trainers: [first = 0, second = 0],
      wild,
    } = this.current ?? { trainers: [] };
    const versus = this.contest !== null;
    const event = versus
      ? yield* this.versusEvent(field)
      : wild
        ? yield* this.wildEvent(field, wild)
        : yield* this.call(code.trainerEvent, [field.game, field.at, RULE.single, 0, first, second, 0]);
    const data = this.u32(event + EVENT.data);
    if (!inRam(event) || !inRam(data) || this.deps.field()?.busy !== false) return false;
    if (versus) this.w32(data + EVENT_DATA.keepsSetup, 0);
    else if (!wild) {
      // Sin guion que lo siga: al perder, el juego lo lleva él mismo al Centro Pokémon.
      this.w32(data + EVENT_DATA.scripted, 0);
      this.w32(data + EVENT_DATA.staysOnLoss, 0);
    }
    this.w32(event + EVENT.func, wild ? this.program!.wild : this.program!.event);
    this.box('event', event);
    this.box('data', data);
    this.box('setup', this.u32(data + (wild ? WILD_DATA.setup : EVENT_DATA.setup)));
    this.box('wild', wild ? 1 : 0);
    this.box('versus', versus ? 1 : 0);
    this.box('patience', PATIENCE);
    this.box('phase', PHASE.held);
    yield* this.call(code.startEvent, [field.game, event]);
    return true;
  }

  /** El de un combate entre consolas, que también pide la preparación hecha. Aún no se sabe el puesto ni la regla: se vuelve a llenar. */
  private *versusEvent(field: MapField): Generator<void, number> {
    const { code } = this.ready();
    const setup = yield* this.call(code.createSetup, [HEAP]);
    if (!inRam(setup)) throw new GaveUp();
    yield* this.fillVersus(setup, false);
    return yield* this.call(code.versusEvent, [field.game, field.at, setup, 0]);
  }

  /** El evento de un salvaje, que pide la preparación ya hecha y con el suyo dentro. */
  private *wildEvent(field: MapField, { species: [species], transition }: DuoWild): Generator<void, number> {
    const { code } = this.ready();
    const setup = yield* this.call(code.createSetup, [HEAP]);
    if (!inRam(setup)) throw new GaveUp();
    yield* this.fill(setup, 0, 0);
    yield* this.putWild(setup, 0, { species, level: 1, form: 0 });
    return yield* this.call(code.wildEvent, [field.game, field.at, setup, 0, transition]);
  }

  /** La preparación de un combate de dos consolas, contra esos dos entrenadores o, con ceros, sin nadie. */
  private *fill(setup: number, first: number, second: number): Script {
    const data = this.u32(this.u32(this.deps.gamePointer) + game.data);
    yield* this.call(this.code().fillDuo, [setup, data, this.program!.handle, 1, this.side * 2, first, second, HEAP]);
  }

  /** Pone un salvaje nuevo, creado como los del juego, en el equipo de uno de los dos puestos de enfrente. */
  private *putWild(setup: number, foe: 0 | 1, { species, level, form }: { species: number; level: number; form: number }, owner = 0): Script {
    const { code } = this.ready();
    const party = this.foeParty(setup, foe);
    const at = party + PARTY.mons;
    if (!inRam(party)) throw new GaveUp();
    // Los IV y el PID, al azar; y el dueño, quien se lo ha encontrado: de él depende que sea variocolor.
    yield* this.call(code.createMon, [at, species, level, owner, 0, -1, 0, -1]);
    if (form !== 0) {
      yield* this.call(code.setMon, [at, FORM_DATA, form]);
      yield* this.call(code.calcStats, [at]);
    }
    if (this.monAt(at)?.species !== species) throw new GaveUp();
    this.w32(party + PARTY.count, 1);
  }

  /** Los dos salvajes, uno en cada equipo de enfrente: juntos en uno, el juego saca otra vez al que queda. Los de quien decide son los que valen. */
  private *putWilds(setup: number, { species }: DuoWild, first: Uint8Array | null): Script {
    const second = this.side === 0 ? this.second : null;
    let owner = 0;
    if (first) editPartyPk5(first.slice(), (data) => void (owner = data.getUint32(MON_AT.trainerId, true)));
    if (first) {
      this.write(this.foeParty(setup, 0) + PARTY.mons, first);
      this.w32(this.foeParty(setup, 0) + PARTY.count, 1);
    } else yield* this.putWild(setup, 0, { species: species[0], level: 1, form: 0 });
    yield* this.putWild(setup, 1, second ?? { species: species[1], level: 1, form: 0 }, owner);
    this.w32(setup + SETUP.type, WILD_TYPE);
  }

  /** El combate retenido pasa a ser uno de dos consolas contra dos rivales. `harder`: en el retado, que manda el equipo de enfrente. */
  private *convert(setup: number, trainers: readonly number[], scene: Uint8Array, theirs: Hello, harder?: { settings: DuoSettings; level?: number }): Script {
    const { code } = this.ready();
    const data = this.u32(this.u32(this.deps.gamePointer) + game.data);
    const [first = 0, second = first] = trainers;
    const { wild } = this.current!;
    const met = wild && this.side === 0 ? (this.read(this.foeParty(setup, 0) + PARTY.mons, PK5_PARTY_SIZE)?.slice() ?? null) : null;
    this.clearLink();
    yield* this.call(code.emptySetup, [setup]);
    yield* this.fill(setup, first, second);
    yield* this.call(code.recorder, [setup, HEAP]);
    if (wild) yield* this.putWilds(setup, wild, met);
    this.write(setup + SETUP.scene, scene.subarray(0, SETUP.sceneSize));
    this.write(setup + SETUP.music, scene.subarray(SETUP.sceneSize));
    this.oneFoe = trainers.length === 1;
    this.raised = harder !== undefined;
    const foes = trainers.map((id, i) => ({ id, party: this.foeParty(setup, i) }));
    if (harder) for (const { party, id } of foes) yield* this.grow(party, id, harder.settings, this.oneFoe ? 6 : 3);
    if (this.oneFoe) yield* this.lend(setup, data, first);
    if (harder) for (const { party, id } of foes) yield* this.raise(party, id, harder.settings, harder.level);
    if (trainers.length) this.teamUp(setup);
    this.arm(theirs);
  }

  /** Los dos de enfrente saben que son compañeros. Va lo último: cargar un entrenador vuelve a poner lo de su ficha. */
  private teamUp(setup: number): void {
    for (const i of [1, 3]) {
      const trainer = this.u32(setup + SETUP.trainers + i * 4);
      if (inRam(trainer)) this.w32(trainer + TRAINER.ai, this.u32(trainer + TRAINER.ai) | DOUBLES_AI);
    }
  }

  private clearLink(): void {
    const { handle, slots, out, in: queue } = this.program!;
    this.write(handle, new Uint8Array(slots - handle));
    for (const at of [out, queue]) this.w32(at, 0);
    this.box('read', 0);
  }

  /** Con la preparación lista: el reparto y el tope de cada uno, la conexión por la app, y el juego sigue. */
  private arm(theirs: Hello): void {
    const mine = this.deps.exp.mine();
    const pair = this.side === 0 ? [mine, theirs] : [theirs, mine];
    this.box('share0', pair[0].share);
    this.box('cap0', pair[0].cap);
    this.box('share2', pair[1].share);
    this.box('cap2', pair[1].cap);
    this.box('logged', 0);
    this.box('caught', 0);
    this.box('thrower', 0);
    this.box('settling', 0);
    this.box('settled', 0);
    this.box('patience', PATIENCE);
    if (!this.deps.memory.writeCode(this.deps.region, this.program!.link(this.side))) throw new GaveUp();
    this.linked = true;
    this.box('phase', PHASE.fight);
  }

  /** Un entrenador solo lleva los dos puestos de su lado. Si no tiene más que un Pokémon, se le presta otro parecido. */
  private *lend(setup: number, data: number, trainer: number): Script {
    const [party, other] = [1, 3].map((i) => this.u32(setup + SETUP.parties + i * 4));
    if (!inRam(party) || !inRam(other)) throw new GaveUp();
    if (this.u32(party + PARTY.count) !== 1) return;
    const { code, teams, previous } = this.ready();
    const spare = spareFor(teams, previous, trainer);
    if (!spare) throw new GaveUp();
    const load = (id: number) => this.call(code.loadTrainer, [setup, data, 3, setup + SETUP.parties + 3 * 4, id, HEAP]);
    yield* load(spare.trainer);
    const mon = this.read(other + PARTY.mons + spare.slot * PK5_PARTY_SIZE, PK5_PARTY_SIZE)?.slice();
    yield* load(trainer);
    if (!mon || !decodePartyPk5(mon)) throw new GaveUp();
    this.write(party + PARTY.mons + PK5_PARTY_SIZE, mon);
    this.w32(party + PARTY.count, 2);
  }

  /** El módulo del combate cargado, o null. */
  private module(): number | null {
    const screen = this.u32(this.u32(this.deps.gamePointer) + game.screen);
    const module = inRam(screen) ? this.u32(screen + SCREEN_DATA) : 0;
    return inRam(module) && this.u32(module + MODULE.setup) === this.box('setup') ? module : null;
  }

  /**
   * El combate por conexión da un puesto a cada uno de cuatro participantes. Contra un entrenador solo, los dos de enfrente son
   * suyos: así saca a cualquiera de su equipo en cualquiera de los dos, y decide qué hacen ambos (#414). Se dice cuando el juego ya
   * ha repartido los puestos y aún no los ha mirado, porque antes espera algo del otro. True si ya se le puede entregar lo que llega.
   */
  private sit(): boolean {
    if (this.seated || this.contest) return true; // en un reto, los puestos son los que reparte el juego
    const module = this.module();
    if (module === null || this.read(module + MODULE.seats, 4)?.join() !== FOUR_SEATS.join()) return false;
    if (this.oneFoe) {
      this.write(module + MODULE.seats, Uint8Array.of(0, 1, 2, 1));
      this.write(module + MODULE.players, Uint8Array.of(3));
      this.write(module + MODULE.trainers, Uint8Array.of(1));
      if (this.side === 0) this.patchLoaded(this.program!.bothSeats);
      // Y con el equipo del último puesto vacío, el juego cuenta en todo lo demás que el primero mueve los dos. El premio ya lo ha mirado.
      this.w32(this.foeParty(this.box('setup'), 1) + PARTY.count, 0);
    }
    // El suyo sale de los rivales de siempre: los subidos solo están en el juego del retado.
    if (this.side === 1 && !this.current?.wild) this.outbox.push(prizePacket(this.u32(module + MODULE.prize)));
    return (this.seated = true);
  }

  /** El premio de siempre, en el combate del retado. El juego aún no ha mirado lo que lo multiplica. */
  private keepPrize(): void {
    if (!this.raised || this.prize === null || !this.seated) return;
    const module = this.module();
    if (module === null) return;
    this.w32(module + MODULE.prize, this.prize);
    this.raised = false;
  }

  /** Espera a que acabe el combate, reparte lo ganado antes de que el juego mire las evoluciones y espera al mapa. */
  private *untilBack(): Script {
    const program = this.program!;
    const site = this.ready().original(program.gains);
    while (this.box('settling') === 0) {
      if (this.box('phase') !== PHASE.fight) throw new GaveUp(); // se ha cargado un estado de antes
      this.deps.exp.inPair({ site: { at: site.address, game: site.bytes }, jump: program.gains });
      this.watchCatches();
      yield* this.spend();
      yield;
    }
    this.watchThrows();
    this.deps.exp.inPair(null);
    const setup = this.box('setup');
    const party = this.u32(setup + SETUP.parties);
    const wild = this.current?.wild;
    let end: End;
    let caught: Uint8Array | null = null;
    if (this.side === 0) {
      const result = this.u32(setup + SETUP.result);
      const won = wild ? result !== RESULT.none && result !== RESULT.lost : result === RESULT.won;
      if (wild && result === RESULT.caught) caught = this.sendCaught(setup);
      this.outbox.push(endPacket({ won, gains: this.gainsOf(2) }));
      end = { won, gains: this.gainsOf(0) };
    } else {
      end = yield* this.until(() => this.end, END_MS);
      yield* this.spend();
      // Lo que diga su copia del combate no vale, y menos una captura o una derrota que no ha habido. Huir sí acaba distinto que ganar.
      const fled = wild && end.won && this.u32(setup + SETUP.result) === RESULT.fled;
      if (!fled) this.w32(setup + SETUP.result, end.won ? RESULT.won : RESULT.lost);
      if (wild && end.won) caught = this.keepCaught(setup, wild);
      // Su juego no sabía que había perdido, y le tenía preparado el premio: con el signo cambiado, lo que se pierde.
      if (!end.won) this.w32(setup + SETUP.prize, -this.loss());
    }
    // Desde aquí el combate cuenta, aunque el otro se vaya.
    this.settled = true;
    const prize = end.won ? this.u32(setup + SETUP.prize) : 0;
    const exp: NonNullable<DuoOutcome['exp']> = [];
    try {
      yield* this.pay(party, end.gains, exp);
      if (end.won) this.keepOneUp(party);
    } catch (err) {
      // El otro ya ha cobrado: volver a antes del combate dejaría una partida con él ganado y la otra no.
      if (!(err instanceof GaveUp)) throw err;
    }
    this.unlink();
    // No se espera a que el mapa quede libre: la escena del retado puede traer otro combate, y también se retiene.
    // Al perder sin guion, el evento no acaba: se convierte en el que lleva al Centro Pokémon.
    yield* this.untilOver();
    this.box('caught', 0);
    this.wayBack = null;
    const name = caught && decodePartyPk5(caught)?.nickname;
    this.finish(end.won ? 'won' : 'lost', prize, exp, name ? [name] : undefined);
  }

  /** Devuelve al juego su conexión, y su evento sigue. */
  private unlink(): void {
    this.linked = false;
    this.deps.memory.writeCode(
      this.deps.region,
      this.program!.link(this.side).map((piece) => this.ready().original(piece)),
    );
    this.box('settled', 1);
  }

  /** Hasta que acaba el evento del combate. */
  private *untilOver(): Script {
    const event = this.box('event');
    while (this.box('phase') === PHASE.fight && this.u32(event + EVENT.func) === this.program!.event && this.deps.field()?.busy !== false) yield;
    this.box('phase', PHASE.idle);
    this.box('settling', 0);
  }

  /**
   * Con salvajes, quien decide apunta quién captura a quién, y el juego del compañero no gasta sus Balls: lo hace `spend`. El código
   * del combate se carga con él.
   */
  private watchCatches(): void {
    if (!this.current?.wild) return;
    this.watchThrows();
    const { catches: all, unspent } = this.program!;
    this.patchLoaded(this.side === 0 ? all : [unspent]);
  }

  /** Cambia unas llamadas del código del combate, si ya está cargado y siguen siendo las del juego. */
  private patchLoaded(pieces: MemoryPiece[]): void {
    const loaded = pieces.every((piece) => this.read(piece.address, piece.bytes.length)?.join() === this.ready().original(piece).bytes.join());
    if (loaded) this.deps.memory.writeCode(this.deps.region, pieces);
  }

  /** En el juego de quien decide: si acaba de lanzarse una Ball, de quién es. La del compañero se le dice. */
  private watchThrows(): void {
    const thrown = this.side === 0 ? this.box('thrower') : 0;
    if (!thrown) return;
    this.box('thrower', 0);
    this.thrower = thrown & 0xff;
    if (this.thrower === PARTNER_SEAT) this.outbox.push(spentPacket(thrown >>> 8));
  }

  /** En el del compañero, gasta las Balls que ha lanzado. */
  private *spend(): Script {
    const bag = this.spent.length ? this.u32(this.box('setup') + SETUP.bag) : 0;
    while (this.spent.length) yield* this.call(this.code().removeItem, [bag, this.spent.shift()!, 1, HEAP]);
  }

  /**
   * En el juego de quien decide, lo capturado: el suyo lo guarda su juego en la pantalla de después, que aún no ha empezado. El del
   * compañero va a su partida, y aquí se queda en una victoria.
   */
  private sendCaught(setup: number): Uint8Array | null {
    const mon = this.read(this.foeParty(setup, 0) + PARTY.mons, PK5_PARTY_SIZE)?.slice();
    if (!mon || !decodePartyPk5(mon)) return null;
    if (this.thrower !== PARTNER_SEAT) return mon;
    this.outbox.push(caughtPacket(mon));
    this.w32(setup + SETUP.result, RESULT.won);
    return null;
  }

  /** En el del compañero: su combate acaba como si lo hubiera capturado él, y su juego hace lo demás. */
  private keepCaught(setup: number, { species }: DuoWild): Uint8Array | null {
    const { caughtMon } = this;
    if (!caughtMon || !species.includes(decodePartyPk5(caughtMon)!.species)) return null;
    this.write(this.foeParty(setup, 0) + PARTY.mons, caughtMon);
    this.write(setup + SETUP.caughtSlot, Uint8Array.of(0));
    this.w32(setup + SETUP.result, RESULT.caught);
    return caughtMon;
  }

  /** Da a cada uno lo suyo en el equipo del combate: después, el juego mira quién evoluciona y lo copia a la partida. */
  private *pay(party: number, gains: readonly Gain[], out: NonNullable<DuoOutcome['exp']>): Script {
    const { code } = this.ready();
    const { cap } = this.deps.exp.mine();
    for (let slot = 0; slot < Math.min(this.u32(party + PARTY.count), PARTY.max); slot++) {
      const { exp, evs } = gains[slot];
      const at = party + PARTY.mons + slot * PK5_PARTY_SIZE;
      const mon = this.monAt(at);
      if (!mon || mon.egg || (exp === 0 && evs.every((n) => n === 0))) continue;
      // El juego ya ha sumado parte del esfuerzo en esta copia, y no lo mismo en los dos: se cuenta desde la partida.
      const was = Object.values(this.team().find((m) => m?.pid === mon.pid)?.evs ?? mon.evs);
      this.edit(at, (data) => setEvs(data, was, evs));
      const top = Math.max(mon.level, Math.min(cap || MAX_LEVEL, MAX_LEVEL));
      const most = yield* this.call(code.levelExp, [mon.species, mon.form, top]);
      let before = 0;
      this.edit(at, (data) => void (before = data.getUint32(MON_AT.exp, true)));
      const total = Math.max(before, mon.level >= top ? before : Math.min(before + exp, most));
      let { level } = mon;
      while (level < top) {
        const next = yield* this.call(code.levelExp, [mon.species, mon.form, level + 1]);
        if (next > total) break;
        level++;
        this.edit(at, (data) => data.setUint32(MON_AT.exp, next, true));
        yield* this.call(code.calcStats, [at]);
        yield* this.learnAt(at, mon);
      }
      this.edit(at, (data) => data.setUint32(MON_AT.exp, total, true));
      yield* this.call(code.calcStats, [at]);
      if (total > before) out.push({ name: mon.nickname, exp: total - before, ...(level > mon.level ? { level } : {}) });
    }
  }

  /** Se puede ganar sin nadie en pie, si cae el último a la vez: el juego no sabe volver al mapa así (#337). */
  private keepOneUp(party: number): void {
    const team = Array.from({ length: Math.min(this.u32(party + PARTY.count), PARTY.max) }, (_, i) => this.monAt(party + PARTY.mons + i * PK5_PARTY_SIZE));
    const first = team.findIndex((m) => m && !m.egg);
    if (first < 0 || team.some((m) => m && !m.egg && m.hp > 0)) return;
    this.edit(party + PARTY.mons + first * PK5_PARTY_SIZE, (data) => data.setUint16(MON_AT.hp, 1, true));
  }

  /** Lo que cuesta perder: por el nivel del más fuerte y las medallas. */
  private loss(): number {
    const badges = (this.deps.badges() ?? 0).toString(2).replaceAll('0', '').length;
    return (this.fighterLevel() ?? 0) * LOSS[Math.min(badges, LOSS.length - 1)];
  }

  /** Lo que aprende en el nivel al que acaba de subir. Lo que no le cabe lo decide el jugador. */
  private *learnAt(at: number, { pid, nickname }: PartyMon): Script {
    const { slots } = this.program!;
    this.w32(slots, 0);
    for (let i = 0; i < 20; i++) {
      const move = yield* this.call(this.code().levelMove, [at, slots, HEAP]);
      if (move === 0) return;
      if (move === KNOWN || !(move & NO_ROOM)) continue;
      const knows = this.monAt(at)?.moves.map((m) => m.id) ?? [];
      const wanted = { pid, name: nickname, move: move & ~NO_ROOM, knows };
      if (!this.toLearn.some((m) => m.pid === pid && m.move === wanted.move)) this.toLearn.push(wanted);
    }
  }

  private *teach(pid: number, move: number, instead: number): Script {
    const save = this.deps.save();
    if (save === null) return;
    const party = save + game.save.party;
    // Por el PID, que no va cifrado: el juego puede tenerlo a medio descifrar, y no aprendería el movimiento.
    const at = Array.from({ length: Math.min(this.u32(party + PARTY.count), PARTY.max) }, (_, i) => party + PARTY.mons + i * PK5_PARTY_SIZE).find(
      (a) => this.u32(a) === pid,
    );
    if (at !== undefined) yield* this.call(this.code().setMove, [at, move, instead]);
  }

  private finish(result: DuoOutcome['result'], prize = 0, exp: NonNullable<DuoOutcome['exp']> = [], caught?: string[]): void {
    const { trainers, names } = this.current ?? { trainers: [], names: [] };
    const levels = exp.flatMap(({ name, level }) => (level === undefined ? [] : [{ name, level }]));
    this.ended = { result, trainers, names, prize, levels, ...(exp.length ? { exp } : {}), ...(caught ? { caught } : {}) };
    this.reset();
  }

  private reset(): void {
    this.deps.exp.inPair(null);
    this.state = 'idle';
    this.current = null;
    this.script = null;
    this.wayBack = null;
    this.settled = false;
    this.inbox = [];
  }

  // ---- La partida y el combate

  private held = (): boolean => this.program !== null && this.box('phase') === PHASE.held;

  /** Hay un combate en marcha que no es en pareja. */
  private inBattle(): boolean {
    if (!this.program || typeof this.rom !== 'object' || !this.rom) return false;
    let event = this.u32(this.u32(this.deps.gamePointer) + game.map.event);
    // El de arriba puede ser la transición, que es otro evento que abre el del combate.
    for (let i = 0; i < 8 && inRam(event); i++, event = this.u32(event + EVENT.parent)) {
      const func = this.u32(event + EVENT.func);
      if (func === this.rom.code.event.func || (func === this.program.event && this.box('phase') !== PHASE.held)) return true;
    }
    return false;
  }

  private team(): (PartyMon | null)[] {
    const save = this.deps.save();
    const at = (save ?? 0) + game.save.party;
    const count = save === null ? 0 : this.u32(at + PARTY.count);
    return count > PARTY.max ? [] : Array.from({ length: count }, (_, i) => this.monAt(at + PARTY.mons + i * PK5_PARTY_SIZE));
  }

  private monAt(at: number): PartyMon | null {
    const raw = this.read(at, PK5_PARTY_SIZE);
    return raw && decodePartyPk5(raw);
  }

  private edit(at: number, change: (data: DataView) => void): void {
    const raw = this.read(at, PK5_PARTY_SIZE);
    const changed = raw && editPartyPk5(raw.slice(), change);
    if (!changed) throw new GaveUp();
    this.write(at, changed);
  }

  /** El equipo de uno de los dos puestos de enfrente. */
  private foeParty = (setup: number, foe: number): number => this.u32(setup + SETUP.parties + (1 + 2 * foe) * 4);
  private trainersOf = (setup: number) => [1, 3].map((i) => this.trainerAt(setup, i)).filter((id, i, all) => id !== 0 && all.indexOf(id) === i);

  private trainerAt(setup: number, i: number): number {
    const trainer = this.u32(setup + SETUP.trainers + i * 4);
    return inRam(trainer) ? this.u32(trainer + TRAINER.id) : 0;
  }

  private sceneOf(setup: number): Uint8Array {
    const [scene, music] = [this.read(setup + SETUP.scene, SETUP.sceneSize), this.read(setup + SETUP.music, SETUP.musicSize)];
    if (!scene || !music) throw new GaveUp();
    return Uint8Array.from([...scene, ...music]);
  }

  // ---- Hablar con el juego

  private ready(): Exclude<Duel['rom'], string | null> {
    if (!this.program || !this.rom || typeof this.rom !== 'object') throw new GaveUp();
    return this.rom;
  }
  private code = (): DuoCode => this.ready().code;

  private *until<T>(get: () => T | null, ms = HELLO_MS): Generator<void, T> {
    const limit = this.now() + ms;
    for (;;) {
      const value = get();
      if (value !== null) return value;
      if (this.now() > limit) throw new GaveUp();
      yield;
    }
  }

  /** Pide al juego que llame a una función, y espera a lo que contesta. */
  private *call(func: number, args: readonly number[]): Generator<void, number> {
    if (args.length > MAX_ARGS) throw new Error(`Una función del juego recibe ${MAX_ARGS} datos como mucho`);
    const limit = this.now() + CALL_MS;
    for (let i = 0; i < MAX_ARGS; i++) this.box(`a${i}` as Field, args[i] ?? 0);
    this.box('func', func | 1);
    while (this.box('func') !== 0) {
      if (this.now() > limit) throw new GaveUp();
      yield;
    }
    return this.box('result');
  }

  private box(field: Field, value?: number): number {
    const at = this.program!.box[field];
    if (value !== undefined) this.w32(at, value);
    return value ?? this.u32(at);
  }

  private read = (address: number, length: number): Uint8Array | null => this.deps.memory.read(this.deps.region, { address, length })?.raw ?? null;
  private write = (address: number, bytes: Uint8Array): void => void this.deps.memory.write(this.deps.region, address, bytes);
  private u32 = (address: number): number => this.deps.memory.read(this.deps.region, { address, length: 4 })?.u32(address) ?? 0;
  private u16 = (address: number): number => this.deps.memory.read(this.deps.region, { address, length: 2 })?.u16(address) ?? 0;
  private w32 = (address: number, value: number): void => this.write(address, word(value));
}

const NOTHING: Gain = { exp: 0, evs: [0, 0, 0, 0, 0, 0] };
const NO_SCENE = new Uint8Array(SETUP.sceneSize + SETUP.musicSize);

/** Cómo acaba un reto, según el juego. Huir es rendirse. */
const resultOf = (result: number): BattleResult => (result === RESULT.won || result === VERSUS.theyFled ? 'won' : result === VERSUS.draw ? 'draw' : 'lost');

/** Los Pokémon de un equipo, tal como los guarda el juego. */
function rawMons(party: Uint8Array): Uint8Array[] {
  const count = new DataView(party.buffer, party.byteOffset).getUint32(PARTY.count, true);
  return count > PARTY.max ? [] : Array.from({ length: count }, (_, i) => party.slice(PARTY.mons + i * PK5_PARTY_SIZE, PARTY.mons + (i + 1) * PK5_PARTY_SIZE));
}
const pidOf = (raw: Uint8Array): number => new DataView(raw.buffer, raw.byteOffset).getUint32(0, true);
const same = (a: Uint8Array | null, b: Uint8Array): boolean => a?.length === b.length && a.every((v, i) => v === b[i]);
const rivalMon = (mon: WirePokemon): PartyMon | null => (mon.format === 'pk5' && parseWirePokemon(mon) ? decodePartyPk5(fromWire(mon)) : null);
function canFight(mon: WirePokemon): boolean {
  const known = rivalMon(mon);
  return known !== null && !known.egg && known.hp > 0;
}

/** El esfuerzo que tenía y el que gana, con los topes del juego: 255 en cada una y 510 en total. */
function setEvs(data: DataView, was: readonly number[], gained: readonly number[]): void {
  let sum = was.reduce((a, b) => a + b, 0);
  was.forEach((n, i) => {
    const more = Math.max(0, Math.min(gained[i], EVS.each - n, EVS.all - sum));
    data.setUint8(MON_AT.evs + i, n + more);
    sum += more;
  });
}

/** Lo que ocupa el equipo de un combate: para quien prepare uno. */
export { PARTY_SIZE };
