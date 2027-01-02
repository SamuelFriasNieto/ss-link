// Un combate en pareja en X e Y, contra entrenadores (ADR 0038) o contra dos salvajes (ADR 0050): pone el código en el juego, retiene
// el combate, lo convierte en uno de dos consolas contra dos rivales y, al acabar, deja que cada juego cierre el suyo. Los pasos van en
// guiones (generadores) que avanzan un poco en cada fotograma: cada llamada a una función del juego tarda al menos uno en volver.
//
// Los dos juegos hacen la cuenta entera del combate, y tienen que hacer la misma: la experiencia se apunta en vez de darla (`gains`),
// y cada juego la reparte a los suyos al acabar (`pay`), con su reparto y su tope (`exp/`). El premio lo lleva el propio juego. Lo que
// no sabe el del compañero es que han perdido, ni qué ha capturado: se le dice.
//
// Los combates entre jugadores (ADR 0058, `player`) usan el mismo mapa retenido y la misma conexión.
import { type MemoryPiece, type MemoryView, type Unavailable, unavailable } from '@ss-link/core';
import {
  type BattleResult,
  decodePartyPk6,
  type DuoBattle,
  type DuoChallenge,
  type DuoMove,
  type DuoOutcome,
  type DuoPacket,
  type DuoPhase,
  type DuoSettings,
  type DuoWild,
  editPartyPk6,
  fromWire,
  type LearnedMove,
  MAX_SPECIES_GEN6,
  parseWirePokemon,
  type PartyMon,
  type PlayerBattle,
  spareFor,
  toWire,
  type WirePokemon,
} from '@ss-link/family-pokemon';
import { type CallPlace, type GameCall, GameCaller, moduleSegment, OwnMemory } from '@ss-link/system-3ds';
import type { Field as MapField } from '../overworld/field';
import type { ProgramData } from '../programs';
import { bytes, flagReader, follow, type Game, isGirl, loadedMap, modules, pokedex, pokemon, readProgram, started, variableReader } from '../readers';
import { loadedTable } from '../wild/loaded';
import { TABLES } from '../wild/table';
import { BOSSES, extrasFor } from './difficulty';
import { type DuoCode, findDeliver, findDuoCode, oneFoePieces, PATCH_SIZE, rollLinks, type RollQuestion, versusExpPieces } from './functions';
import { aheadOf, clearedFlag, seatOf } from './league';
import {
  BOX_SIZE,
  boxAt,
  buildProgram,
  EVENT,
  type Field,
  GAIN,
  isJump,
  NEW_MON,
  OWN,
  PATIENCE,
  PHASE,
  PLACES,
  POWER_LEVEL,
  type Program,
  QUEUE,
  SETUP,
} from './program';
import type { Trainers } from './trainers';
import { secondWild, type Wild } from './wild';
import {
  caughtPacket,
  endPacket,
  fillIn,
  fitsVersus,
  helloPacket,
  isOrder,
  isSafe,
  ORDER,
  orderOf,
  OURS,
  readOut,
  readScore,
  readSync,
  readWild,
  SCENE_SIZE,
  scorePacket,
  SITUATION_SIZE,
  syncPacket,
  targetOf,
  throwerIn,
  type WildMet,
  wildPacket,
} from './wire';

/** Cuánto espera el compañero a que su mapa quede libre. */
const JOIN_MS = 60_000;
/** Cuánto puede tardar el juego en hacer algo que se le pide, y cuánto el otro en contestar antes de empezar. */
const CALL_MS = 10_000;
const HELLO_MS = 30_000;
/** Lo que espera el compañero a que acabe también el juego del retado. Si la pareja se va, lo dice `partnerGone`. */
const END_MS = 10 * 60_000;
/** Cada cuánto se mira si queda alguien que pueda luchar: descifrar el equipo cuesta. */
const CHECK_MS = 1000;
/** En un reto: lo que se le da a este juego para acabar el suyo si el otro se va con el combate decidido, y cada cuánto se cuentan los que pueden luchar. */
const CLOSE_MS = 30_000;
const COUNT_MS = 250;

const [WILD, TRAINER] = [0, 1];
const [SINGLE, DOUBLE] = [0, 1];
/** Con qué se piden el montón del combate y uno entre dos consolas conectadas. */
const [HEAP, LINKED] = [8, 1];
/**
 * En las marcas del combate: se puede perder sin que pase nada; el salvaje no es de los que salen sin más (las tres que pone el juego a
 * los del Pokéradar y los que se le parecen); y este jugador no había visto nunca al salvaje.
 */
const [CAN_LOSE, SPECIAL, UNSEEN] = [0x100, 0x284, 0x40];
/** Cómo acaba: perdido (los dos primeros), ganado, o con un salvaje capturado. Lo demás es que alguien ha huido. */
const RESULT = { lost: 0, won: 1, drawn: 2, fled: 3, theyFled: 4, caught: 5 };
/** Lo que se puede apostar: lo que admite el canal de los retos (ADR 0059). Y lo que cabe en la cartera del juego. */
const MONEY = { wager: 999_999, most: 9_999_999 };
/** El número del salvaje capturado, si no hay ninguno. */
const NOT_CAUGHT = 6;
/** El puesto del compañero. */
const PARTNER_SEAT = 2;
/** Los puestos de enfrente. */
const FOES = [1, 3] as const;
/** De los datos con los que se crea el evento: los dos entrenadores. Lo demás, a cero. */
const EVENT_DATA = { size: 0x14, trainer: 0x04, other: 0x06 };
/** De un entrenador ya cargado: su número, cómo juega, lo que paga por cada nivel de su último Pokémon y el objeto con su nombre. */
const TRAINER_AT = { id: 0x08, ai: 0x0c, pays: 0x17, name: 0x28 };
/** En `ai`: elige pensando en un combate doble. La llevan los entrenadores de dobles del juego; sin ella, ataca también a su compañero (#602). */
const DOUBLES_AI = 0x80;
/** Lo más que admite el nombre de un rival al invitar (`parseBattleMsg`). */
const NAME_MAX = 16;
/** De un Pokémon, ya descifrado. */
const MON_AT = { owner: 0x0c, exp: 0x10, evs: 0x1e, hp: 0xf0, maxHp: 0xf2 };
/** El esfuerzo que admite el juego en cada característica y en todas. */
const EVS = { each: 252, all: 510 };
/** Los de más de un jefe: con IV medios y un PID suyo, que no es de variocolor. */
const EXTRA = { iv: 15, pid: 0x4000_0000 };
const MAX_LEVEL = 100;
/** En los datos de un Pokémon nuevo, lo que se deja al azar, y cómo elegir su dueño: el que se dice, o uno con el que no sea variocolor. */
const ANY = -1;
const OWNER = { given: 0, notShiny: 1 };
/** El combate del compañero se crea contra un entrenador cualquiera, y luego se le cambia la preparación. */
const STAND_IN = 1;
/** Lo que se pierde al caer, por cada nivel del más fuerte, según las medallas. */
const LOSS = [8, 16, 24, 36, 48, 64, 80, 100, 120];

export interface DuelDeps {
  /** Dónde acaba el programa, que es donde va el buzón de las llamadas. Undefined mientras se lee la ROM, y null si no cuadra. */
  end(): number | null | undefined;
  field(): MapField | null;
  /** De la ROM. Null si no están. */
  trainers(): Promise<Trainers | null>;
  /** El tope de nivel de este jugador (ADR 0056), o null. */
  cap(): number | null;
  /** Lo que aprende esa especie por nivel, o null si no se puede leer. */
  learns(species: number, form: number): Promise<readonly Pick<LearnedMove, 'id' | 'level'>[] | null>;
  now?: () => number;
  /** El repelente constante de la app está puesto. */
  noWild?: () => boolean;
  /** El azar del segundo salvaje, de 0 a 1. */
  random?: () => number;
}

type Script = Generator<void, void>;
class GaveUp extends Error {}

/** Un entrenador de enfrente: su número y su equipo en el combate. */
interface Foe {
  id: number;
  party: number;
}

/** Uno que crea el juego. Lo que no se dice, al azar. */
interface Born extends Wild {
  pid?: number;
  owner?: number;
  iv?: number;
}

interface Member {
  mon: PartyMon;
  exp: number;
}

/** Un reto entre jugadores, desde que se reserva el mapa. */
interface Contest {
  wager: number;
  exp: boolean;
  double: boolean;
  before: readonly Member[];
  prepared: boolean;
  started: boolean;
  /** Lo que lleva apuntado este juego en `gains`. */
  gains: Uint8Array<ArrayBuffer>;
  /** Decidido: lo que diga el juego del lado 0. */
  result: BattleResult | null;
  /** Desde cuándo falta el otro, y desde cuándo no se puede tocar el juego. */
  leftAt: number | null;
  lostAt: number | null;
  /** Ya se ha vuelto a antes, y solo falta repartir lo ganado. */
  closing: boolean;
}
const OPPOSITE = { won: 'lost', lost: 'won', draw: 'draw' } as const;
/** Cómo acaba un reto, según el juego. Huir es rendirse. */
const resultOf = (result: number): BattleResult => (result === RESULT.won || result === RESULT.theyFled ? 'won' : result === RESULT.drawn ? 'draw' : 'lost');

const words = (...values: number[]) => new Uint8Array(Uint32Array.from(values, (v) => v >>> 0).buffer);
const same = (a: Uint8Array | null, b: Uint8Array): boolean => a?.length === b.length && a.every((v, i) => v === b[i]);

/** Suma esfuerzo, sin pasar de lo que admite el juego. */
function addEvs(data: DataView, gained: readonly number[]): void {
  const at = (stat: number) => MON_AT.evs + stat;
  let sum = gained.reduce((all, _, stat) => all + data.getUint8(at(stat)), 0);
  gained.forEach((n, stat) => {
    const now = data.getUint8(at(stat));
    const more = Math.max(0, Math.min(n, EVS.each - now, EVS.all - sum));
    data.setUint8(at(stat), now + more);
    sum += more;
  });
}

const canFight = ({ mon }: Pick<Member, 'mon'>): boolean => !mon.egg && mon.hp > 0;
/** Si el juego conoce su objeto, su habilidad y sus movimientos: los topes de la red son los del programa que más tiene. */
const knownTo = ({ texts }: ProgramData['archives'], mon: PartyMon): boolean =>
  mon.item < texts.item.count && mon.ability < texts.ability.count && mon.moves.every(({ id }) => id < texts.move.count);
const rivalMon = (mon: WirePokemon): PartyMon | null => (mon.format === 'pk6' && parseWirePokemon(mon) ? decodePartyPk6(fromWire(mon)) : null);

export class Duel implements DuoBattle {
  private readonly now: () => number;
  /** Cómo son los objetos de este juego, y dónde está cada cosa en el evento de un combate. */
  private readonly layout: ProgramData['program'];
  private readonly at: ProgramData['program']['battle']['event'];
  private trainers: Trainers | 'reading' | 'none' | null = null;
  /** Las funciones del juego, que se buscan una vez con el juego en marcha: son cuatro megas. Null si falta alguna. */
  private code: DuoCode | null | undefined;
  private program: Program | null = null;
  private caller: GameCaller | null = null;
  private own: OwnMemory | null = null;
  /** El código está puesto en este fotograma. */
  private installed = false;
  private partner = false;
  /** La pareja está cerca y puede unirse ya a un salvaje. */
  private nearby = false;
  private solo: DuoSettings | null = null;
  private checked = { at: -Infinity, able: false };

  /** `solo`: el rival crece antes de pelear a solas. */
  private state: DuoPhase | 'solo' = 'idle';
  private current: DuoChallenge | null = null;
  private script: Script | null = null;
  private side: 0 | 1 = 0;
  private event = 0;
  private inbox: DuoPacket[] = [];
  private outbox: DuoPacket[] = [];
  private scene: Uint8Array | null = null;
  private won: boolean | null = null;
  /** Con salvajes: el segundo, en el juego del retado; y en el del compañero, lo que decide las capturas y lo que ha capturado. */
  private second: Wild | null = null;
  private met: WildMet | null = null;
  private prey: Uint8Array | null = null;
  /** El puesto de quien ha lanzado la última Ball. */
  private thrower: number | null = null;
  /** Hasta dónde ha llegado cada juego, y lo último que ha dicho este. */
  private synced: [number, number] = [0, 0];
  private asked = 0;
  /** Solo hay un entrenador enfrente. */
  private oneFoe = false;
  /** `DllBattle` aún no tiene nuestros cambios. */
  private unfitted = false;
  /** Las funciones de la conexión del juego están cambiadas. */
  private linked = false;
  /** El combate ya se ha decidido: que el otro se vaya no cambia nada. */
  private settled = false;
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
      this.load();
      const { texts } = this.game;
      if (this.now() - this.counted.at >= COUNT_MS) this.counted = { at: this.now(), fighters: this.team()?.filter(canFight).length ?? 0 };
      const { fighters } = this.counted;
      const never = this.trainers === 'none' || this.code === null || this.deps.end() === null || started(this.game) === 'other';
      const free =
        fighters > 0 &&
        this.installed &&
        !this.contest &&
        !this.script &&
        this.phase() === 'idle' &&
        this.box('phase') === PHASE.idle &&
        this.deps.field()?.busy === false;
      return {
        rules: this.layout.story.id,
        format: 'pk6',
        money: Math.min(this.money(), MONEY.wager),
        fighters,
        busy: never ? texts.noVersus : free ? null : texts.battleBusy,
      };
    },
    reserve: () => {
      if (this.player.status().busy !== null) return null;
      const before = this.team()!;
      const team = this.slots(this.liveParty()!).flatMap((slot) => {
        const raw = pokemon(this.game, slot);
        return raw ? [toWire(raw, 'pk6')] : [];
      });
      if (team.length !== before.length || !team.every((mon) => parseWirePokemon(mon))) return null;
      this.versusResult = null;
      this.contest = {
        wager: 0,
        exp: false,
        double: false,
        before,
        prepared: false,
        started: false,
        gains: new Uint8Array(this.layout.partySize * GAIN.size),
        result: null,
        leftAt: null,
        lostAt: null,
        closing: false,
      };
      this.current = { trainers: [], names: [] };
      this.begin('joining', 0, this.asRival(this.contest));
      this.advance(this.script!);
      return this.contest ? team : null;
    },
    prepare: (side, { wager, exp, double }, rival) => {
      const { contest } = this;
      const needed = double ? 2 : 1;
      if (!contest || contest.prepared || !Number.isInteger(wager) || wager < 0 || wager > Math.min(this.money(), MONEY.wager)) return false;
      const mons = rival.map(rivalMon);
      if (mons.length > this.layout.partySize || mons.includes(null) || mons.filter((mon) => mon && canFight({ mon })).length < needed) return false;
      if (!mons.every((mon) => mon && knownTo(this.game.version.archives, mon))) return false;
      if (contest.before.filter(canFight).length < needed) return false;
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
    this.layout = game.version.program;
    this.at = this.layout.battle.event;
  }

  // ---- Lo que ve la aplicación

  available(): true | Unavailable {
    const { texts } = this.game;
    if (this.trainers === 'none' || this.code === null || this.deps.end() === null) return unavailable(texts.noDuo);
    if (started(this.game) === 'other') return unavailable(texts.cannotRead);
    const team = this.team();
    if (!team) return unavailable(texts.notStarted);
    return team.some(({ mon }) => !mon.egg && mon.hp > 0) || unavailable(texts.noneAble);
  }

  expect(partner: boolean, wild = false): void {
    this.partner = partner;
    this.nearby = wild;
    if (partner) this.load();
  }

  soloSettings(settings: DuoSettings | null): void {
    this.solo = settings;
    if (this.soloActive()) this.load();
  }

  private load(): void {
    if (this.trainers) return;
    this.trainers = 'reading';
    this.deps.trainers().then(
      (found) => (this.trainers = found ?? 'none'),
      () => (this.trainers = 'none'),
    );
  }

  /** Si los ajustes a solas cambian algo: solo entonces se retienen los combates sin pareja. */
  private soloActive = (): boolean => this.solo !== null && (this.solo.difficulty !== 'Normal' || this.solo.bosses !== null || this.solo.trainers !== null);

  fighterLevel(): number | undefined {
    return this.strongest() || undefined;
  }

  phase = (): DuoPhase =>
    this.state === 'solo' ? 'fighting' : this.state === 'idle' && modules(this.game).has(this.layout.battle.module) ? 'busy' : this.state;
  challenge = (): DuoChallenge | null => (this.state === 'challenged' ? this.current : null);
  /** Aquí nadie sigue sin el otro: se vuelve a antes del combate. */
  alone = (): boolean => false;
  moves = (): readonly DuoMove[] => this.toLearn;

  learn(pid: number, move: number, instead: number | null): void {
    const i = this.toLearn.findIndex((m) => m.pid === pid && m.move === move);
    if (i < 0) return;
    this.toLearn.splice(i, 1);
    if (instead === null || instead < 0 || instead > 3) return;
    this.taught.push({ pid, move, instead });
    for (const other of this.toLearn) if (other.pid === pid) other.knows = other.knows.with(instead, move);
  }

  outcome(): DuoOutcome | null {
    const out = this.ended;
    this.ended = null;
    return out;
  }

  fightAlone(): void {
    if (this.state !== 'challenged') return;
    this.reset();
    if (this.held()) this.letGo();
  }

  /** El combate retenido se pelea a solas: contra entrenadores, con los ajustes, si cambian algo. */
  private letGo(): void {
    const wild = this.u8(this.box('event') + this.at.setup + SETUP.foe) === WILD;
    if (!this.soloActive() || wild) return void this.box('phase', PHASE.alone);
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
    const [map, flag, variable, girl] = [loadedMap(this.game), flagReader(this.game), variableReader(this.game), isGirl(this.game)];
    return map !== null && flag && variable && girl !== null ? aheadOf(this.game.version.programId, { map, flag, variable, girl }) : [];
  }

  join(challenge: DuoChallenge): void {
    if (this.state !== 'idle' || this.available() !== true || modules(this.game).has(this.layout.battle.module) || !this.canLoad(challenge)) return;
    this.current = challenge;
    this.begin('joining', 1, this.asPartner());
  }

  /** Si puede unirse ya a dos salvajes de la pareja: no hay espera, así que el mapa tiene que estar libre ahora. Con un Repelente, a solas. */
  wildReady(): boolean {
    const at = started(this.game);
    if (!this.installed || typeof at !== 'number' || !this.checked.able || this.phase() !== 'idle' || this.deps.field()?.busy !== false) return false;
    return !this.deps.noWild?.() && this.read(this.u32(at + this.layout.gameData) + this.layout.repel, 1)?.[0] === 0;
  }

  /** Anular los salvajes que esperan, sin combate: la pareja ha encontrado los suyos a la vez. */
  drop(): void {
    if (this.state !== 'challenged' || !this.current?.wild || !this.held()) return;
    this.dismiss();
    this.reset();
  }

  /** El evento retenido acaba sin combate. */
  private dismiss(): void {
    this.w32(this.event + EVENT.step, EVENT.over);
    this.box('phase', PHASE.alone);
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

  exchange(received: readonly DuoPacket[]): DuoPacket[] {
    if (this.undoing) this.rollback(this.undoing.result);
    if (this.contest) {
      // Reservado, el mapa espera quieto. Desde que empieza lo lleva `player`, que es quien manda los paquetes.
      if (!this.contest.started) this.play(this.contest);
      return [];
    }
    if (this.lost) this.giveUp();
    if (this.state === 'fighting' && !this.settled) {
      if (received.every(isSafe)) this.receive(received);
      else this.partnerGone();
    }
    this.installed = this.keepAlive();
    if (!this.installed) return [];
    if (this.now() - this.checked.at >= CHECK_MS) this.checked = { at: this.now(), able: this.available() === true };
    this.box('armed', (this.partner || this.soloActive()) && this.state === 'idle' && this.checked.able ? 1 : 0);
    if (this.state !== 'idle') this.box('patience', PATIENCE);
    // Un estado cargado mientras se esperaba a la pareja: el combate retenido ya no está, y el reto no vale.
    if ((this.state === 'challenged' || this.state === 'solo') && !this.held()) this.reset();
    if (this.state === 'idle') this.tidy();
    if (this.state === 'idle' && this.held()) this.hold();
    if (this.state === 'idle' && !this.script && this.taught.length > 0) this.script = this.teach(this.taught[0]);
    if (this.script) this.advance(this.script);
    if (this.linked) this.carry();
    return this.outbox.splice(0);
  }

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
    this.box('patience', PATIENCE);
    if (this.script) this.advance(this.script);
    if (this.linked) this.carry();
    // Si se corta, no se pierde lo ganado hasta aquí.
    if (this.linked && this.box('phase') === PHASE.fight) contest.gains = this.gains();
    return this.outbox.splice(0);
  }

  /** Alguno de los dos se va. Con el combate decidido, lo que cuenta es lo que ha pasado: solo falta que acabe este juego. */
  private depart(result: 'won' | 'lost'): void {
    const { contest } = this;
    if (!contest?.started || contest.closing || this.undoing) return;
    if (contest.result) contest.leftAt ??= this.now();
    else {
      if (this.linked && this.box('phase') === PHASE.fight) contest.gains = this.gains();
      this.rollback(result);
    }
  }

  /** Vuelve a antes del reto y lo liquida con ese resultado: null, si no ha llegado a empezar. */
  private rollback(result: BattleResult | null): void {
    const { contest } = this;
    if (!contest) return;
    if (this.wayBack && !this.wayBack.back()) {
      this.undoing = { result }; // se vuelve a probar en el siguiente fotograma
      return;
    }
    this.undoing = this.wayBack = this.script = null;
    this.linked = false;
    this.outbox = [];
    // Un empate sin decidir es un reto que no ha podido seguir: no cuenta.
    const annulled = result === null || (result === 'draw' && contest.result === null);
    if (!contest.exp || annulled || contest.gains.every((n) => n === 0)) return this.settle(result);
    contest.closing = true;
    contest.result = result;
    this.script = this.recover(contest, result);
  }

  /** Lo ganado, sobre el equipo de la partida, con el mapa quieto para que el jugador no lo cambie entre medias. Aquí nadie evoluciona. */
  private *recover({ before, gains }: Contest, result: BattleResult): Script {
    try {
      yield* this.takeMap();
      const party = this.liveParty();
      if (party !== null) yield* this.pay(party, before, gains);
      if (!this.held()) throw new GaveUp(); // se ha cargado un estado
      this.dismiss();
      yield* this.until(() => (this.deps.field()?.busy === false ? true : null), CALL_MS);
    } catch (err) {
      if (!(err instanceof GaveUp)) throw err;
    }
    this.settle(result);
  }

  /** La apuesta cambia de manos aquí, y solo aquí. */
  private settle(result: BattleResult | null): void {
    const { wager, started: began } = this.contest!;
    const at = this.moneyAt();
    if (began && wager && at !== null && (result === 'won' || result === 'lost'))
      this.w32(at, Math.max(0, Math.min(MONEY.most, this.money() + (result === 'won' ? wager : -wager))));
    this.contest = null;
    this.versusResult = result;
    this.counted.at = -Infinity;
    this.reset();
  }

  private *asRival(contest: Contest): Script {
    yield* this.takeMap();
    while (!contest.started) {
      if (!this.held()) throw new GaveUp(); // se ha cargado un estado de antes
      yield;
    }
    this.outbox.push(helloPacket(this.side, new Uint8Array(SCENE_SIZE)));
    yield* this.until(() => this.scene);
    if (!this.held()) throw new GaveUp();
    const setup = this.event + this.at.setup;
    const heap = yield* this.call(this.code!.heap, [HEAP]);
    yield* this.call(this.code!.emptySetup, [setup]);
    const manager = this.u32(this.game.version.gamePointer);
    yield* this.call(this.code!.fillVersus, [
      setup,
      manager,
      this.event + this.at.scene,
      contest.double ? DOUBLE : SINGLE,
      PLACES.net,
      LINKED,
      this.side,
      heap,
    ]);
    this.link();
    this.box('phase', PHASE.fight);
    yield* this.untilDecided(contest, setup);
  }

  private *untilDecided(contest: Contest, setup: number): Script {
    while (this.box('settling') === 0) {
      if (this.box('phase') !== PHASE.fight) throw new GaveUp(); // se ha cargado un estado de antes
      if (contest.leftAt !== null && this.now() - contest.leftAt > CLOSE_MS) throw new GaveUp(); // ya no puede acabar sin el otro
      yield;
    }
    if (this.side === 0) {
      contest.result = resultOf(this.u8(setup + SETUP.result));
      this.outbox.push(scorePacket(OPPOSITE[contest.result]));
    }
    // Las dos copias del combate pueden separarse: vale la del lado 0.
    const result = yield* this.until(() => contest.result, END_MS);
    if (contest.exp) {
      // La preparación conserva el equipo de antes. El juego solo lo copia a la partida, y mira quién evoluciona, tras uno de entrenador.
      yield* this.pay(this.partyAt(setup, 0), contest.before);
      this.write(setup + SETUP.foe, Uint8Array.of(TRAINER));
      this.w32(setup + SETUP.money, 0);
      this.write(setup + SETUP.result, Uint8Array.of(RESULT.fled));
    } else this.write(setup + SETUP.result, Uint8Array.of(RESULT.won)); // al perder, el juego no sabría seguir en el mapa
    this.unlink();
    this.box('settled', 1);
    while (this.box('phase') === PHASE.fight || this.deps.field()?.busy !== false) yield;
    this.settle(result);
  }

  private money(): number {
    const at = this.moneyAt();
    return at === null ? 0 : this.u32(at);
  }
  private moneyAt(): number | null {
    const at = started(this.game);
    return typeof at === 'number' ? this.u32(at + this.layout.gameData) + this.layout.story.blocks.misc.memory + this.layout.story.money : null;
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
        if (this.synced[0] === this.synced[1] && this.installed) this.box('reached', this.synced[0]);
      } else if (p.type === OURS.hello) {
        if (p.from !== this.side) this.scene = p.data;
      } else if (this.side === 1 && p.type === OURS.wild) this.met = readWild(p.data);
      else if (this.side === 1 && p.type === OURS.caught) this.prey = p.data;
      if (p.type === OURS.end && this.side === 1) this.won = p.data[0] === 1;
      if (p.type === OURS.score && this.side === 1 && this.contest) this.contest.result ??= readScore(p.data);
    }
  }

  /** Lo que va y viene entre el juego y la conexión. */
  private carry(): void {
    this.fit();
    if (!this.linked) return;
    const used = this.u32(PLACES.out);
    if (used > 0) {
      const raw = used <= QUEUE.size - QUEUE.head ? this.read(PLACES.out + QUEUE.head, used) : null;
      const packets = raw && readOut(raw, this.side);
      if (!packets) return this.fail(); // sin ese paquete, los dos se esperarían para siempre
      this.outbox.push(...packets);
      for (const { type, data } of packets) if (orderOf(type) === ORDER.ask) this.thrower = throwerIn(data) ?? this.thrower;
      this.w32(PLACES.out, 0);
    }
    const asked = this.box('asked');
    if (asked !== this.asked) this.outbox.push(syncPacket(this.side, (this.asked = asked)));
    if (this.inbox.length === 0) return;
    const waiting = this.u32(PLACES.in);
    const queue = fillIn((waiting && this.read(PLACES.in + QUEUE.head, waiting)?.slice()) || new Uint8Array(), this.inbox, QUEUE.size - QUEUE.head);
    this.write(PLACES.in + QUEUE.head, queue);
    this.w32(PLACES.in, queue.length);
  }

  /** No puede seguir junto. */
  private fail(): void {
    if (this.contest) this.giveUp();
    else this.partnerGone();
  }

  /**
   * Los cambios en `DllBattle`, en cuanto se carga: que la experiencia se apunte (y entre jugadores, que la haya) y, contra un entrenador solo, que los dos sitios de
   * enfrente son suyos, antes de que los reparta; y en el juego del compañero de unos salvajes, que las capturas salgan como en el del
   * retado. Hasta entonces la conexión no está lista, y el juego espera.
   */
  private fit(): void {
    if (!this.unfitted) return;
    const module = modules(this.game).get(this.layout.battle.module);
    const code = module === undefined ? null : moduleSegment(this.game.memory, this.game.region, module, 'code');
    const view = code && this.game.memory.read(this.game.region, code);
    if (!view) return;
    const deliver = findDeliver(view);
    const seats = this.oneFoe ? oneFoePieces(view, this.side === 0) : [];
    const roll = this.met ? this.rollPieces(view) : [];
    const versus = this.contest?.exp ? versusExpPieces(view, this.side) : [];
    if (deliver === null || !seats || !roll || !versus) return this.fail();
    if (!this.writeCode([...seats, ...roll, ...versus, { address: deliver, bytes: this.program!.gains }])) return;
    this.unfitted = false;
    this.box('ready', 1);
  }

  /** Que las preguntas de la cuenta de una captura las contesten nuestras funciones, o null si no se sabe dónde están. */
  private rollPieces(battle: MemoryView): MemoryPiece[] | null {
    const links = rollLinks(battle);
    if (!links) return null;
    this.box('rollPower', this.u32(links.power));
    return (Object.keys(links) as RollQuestion[]).map((name) => ({ address: links[name], bytes: words(this.program!.roll[name]) }));
  }

  // ---- El código dentro del juego

  /** Lo pone si hace falta, y mira que sigue ahí: un estado guardado puede no traerlo. True si se puede usar. */
  private keepAlive(): boolean {
    const end = this.deps.end();
    if (typeof end !== 'number' || typeof this.trainers !== 'object' || !this.trainers || typeof started(this.game) !== 'number') return false;
    if (!this.partner && !this.versus && !this.soloActive() && this.state === 'idle' && !this.program) return false;
    if (this.code === undefined) this.find(end);
    if (!this.program || !this.own?.ready()) return false;
    const { pieces, hook } = this.program;
    const missing = [...pieces, hook].filter((piece) => !same(this.read(piece.address, piece.bytes.length), piece.bytes));
    if (missing.length === 0) return true;
    // No estaba, o es el de otra versión de la app: lo que haya en los datos tampoco vale.
    this.write(PLACES.box, new Uint8Array(BOX_SIZE));
    return this.writeCode(missing);
  }

  private find(end: number): void {
    const view = readProgram(this.game, end);
    if (!view?.u32(this.layout.start)) return; // la consola aún no lo ha cargado
    const { memory, region, version } = this.game;
    this.code = findDuoCode(view, version.programId);
    if (!this.code) return;
    const place: CallPlace = { site: version.loopSite, to: version.loopStep, block: end };
    this.program = buildProgram(this.code, this.layout);
    this.caller = new GameCaller(memory, region, place);
    this.own = new OwnMemory(memory, region, place, { ...OWN, func: this.code.reserveMemory });
  }

  /** Lo que haya dejado un estado guardado en mitad de un combate que ya no se lleva. */
  private tidy(): void {
    const { link } = this.program!;
    const now = this.read(link[0].address, PATCH_SIZE);
    if (now && isJump(now)) this.unlink();
    if (this.box('phase') === PHASE.fight) this.box('phase', PHASE.idle);
  }

  /** Cambia las funciones de la conexión por las nuestras y se guarda las del juego al lado, para que viajen en un estado guardado. */
  private link(): void {
    const { link } = this.program!;
    const before = link.map(({ address }) => this.read(address, PATCH_SIZE)!.slice());
    if (before.some(isJump)) throw new GaveUp();
    before.forEach((piece, i) => this.write(PLACES.originals + i * PATCH_SIZE, piece));
    for (const queue of [PLACES.out, PLACES.in]) this.w32(queue, 0);
    this.box('asked', 0);
    this.box('reached', 0);
    this.box('id', this.side);
    this.box('ready', 0);
    this.unfitted = true;
    this.write(PLACES.gains, new Uint8Array(this.layout.partySize * GAIN.size));
    if (!this.writeCode(link)) throw new GaveUp();
    this.linked = true;
  }

  private unlink(): void {
    this.linked = false;
    const { link } = this.program!;
    this.writeCode(link.map(({ address }, i) => ({ address, bytes: this.read(PLACES.originals + i * PATCH_SIZE, PATCH_SIZE)!.slice() })));
  }

  // ---- Los guiones

  private begin(state: 'joining' | 'fighting', side: 0 | 1, script: Script): void {
    this.state = state;
    this.side = side;
    this.inbox = [];
    this.outbox = [];
    this.scene = null;
    this.won = null;
    this.met = this.prey = this.thrower = null;
    this.synced = [0, 0];
    this.asked = 0;
    this.settled = this.linked = this.oneFoe = false;
    this.script = script;
    if (this.installed) this.box('armed', 0); // el juego avanza antes del siguiente `exchange`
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
    this.finish('void');
    if (this.held()) this.letGo();
  }

  /** Un entrenador ha retado al jugador, y el combate espera. A solas quedan los que no son de dos contra dos, los aéreos y los que el juego deja perder. */
  private hold(): void {
    const event = this.box('event');
    const setup = event + this.at.setup;
    if (this.u8(setup + SETUP.foe) === WILD) return this.holdWild(event);
    const trainers = this.trainersOf(setup);
    const usual =
      this.u8(setup + SETUP.foe) === TRAINER &&
      this.u8(setup + SETUP.rule) <= DOUBLE &&
      this.u8(event + EVENT.canLose) === 0 &&
      this.u8(setup + SETUP.sky) === 0 &&
      !(this.u32(setup + SETUP.marks) & CAN_LOSE);
    const { programId } = this.game.version;
    const seat = seatOf(
      programId,
      trainers.map(({ id }) => id),
    );
    const shared = seat && { seat, ...(flagReader(this.game)?.(clearedFlag(programId)) ? { cleared: true } : {}) };
    const challenge: DuoChallenge = { trainers: trainers.map(({ id }) => id), names: trainers.map(({ name }) => name), ...shared };
    if (!usual || !this.canLoad(challenge)) return void this.box('phase', PHASE.alone);
    this.event = event;
    this.current = challenge;
    this.state = 'challenged';
  }

  /**
   * Un salvaje ha salido, y el combate espera. A solas quedan las hordas, los de un guion y los que no son de la tabla del mapa, como los
   * del Safari Amistad. Los que están al acecho ni pasan por aquí: su evento es de otra clase.
   */
  private holdWild(event: number): void {
    const setup = event + this.at.setup;
    const usual =
      this.nearby && this.u8(setup + SETUP.rule) === SINGLE && this.u32(event + this.at.wilds) !== 0 && !(this.u32(setup + SETUP.marks) & (CAN_LOSE | SPECIAL));
    const first = usual ? this.monAt(this.partyAt(setup, FOES[0])) : null;
    const at = first && loadedTable(this.game)?.table;
    const wilds = TABLES[this.game.version.programId];
    const table = at ? this.read(at, wilds.size) : null;
    this.second = first && table && secondWild(wilds, table, first, this.deps.random ?? Math.random);
    if (!first || !this.second) return void this.box('phase', PHASE.alone);
    this.event = event;
    // La música va con el escenario, en `hello`; y la entrada de cada uno la pone su juego.
    this.current = { trainers: [], names: [], wild: { species: [first.species, this.second.species], transition: 0, music: 0 } };
    this.state = 'challenged';
  }

  /**
   * A solas, con los ajustes (ADR 0047): el rival crece y sube de nivel, y sigue el combate del juego. Con acompañante, como en el
   * juego. Si algo falla, su equipo vuelve a como estaba.
   */
  private *asAlone(settings: DuoSettings): Script {
    const setup = this.box('event') + this.at.setup;
    if (this.partyAt(setup, PARTNER_SEAT) === 0) {
      const foes = this.foesOf(setup);
      const level = this.fighterLevel();
      const before = foes.map(({ party }) => ({
        party,
        count: this.u8(party + this.layout.partyCount),
        mons: this.allSlots(party).map((slot) => pokemon(this.game, slot)),
      }));
      try {
        for (const foe of foes) yield* this.grow(foe, settings, foes.length > 1 ? 3 : 6);
        for (const foe of foes) yield* this.raise(foe, settings, level);
      } catch (err) {
        if (!(err instanceof GaveUp)) throw err;
        for (const { party, count, mons } of before) {
          mons.forEach((mon, i) => mon && this.putMon(party + i * 4, mon));
          this.write(party + this.layout.partyCount, Uint8Array.of(count));
        }
      }
    }
    this.box('phase', PHASE.alone);
    this.reset();
  }

  /** Los Pokémon de más de un jefe, sin objeto. */
  private *grow({ id, party }: Foe, { difficulty }: DuoSettings, capacity: 3 | 6): Script {
    const { teams, previous } = this.trainers as Trainers;
    let count = this.u8(party + this.layout.partyCount);
    if (count !== teams[id]?.mons.length) return;
    for (const { species, level } of extrasFor(this.game.version.programId, teams, previous, id, difficulty, capacity)) {
      yield* this.add(party, { species, level, form: 0, pid: EXTRA.pid + id * 8 + count, iv: EXTRA.iv });
      count++;
    }
  }

  /** El juego crea uno y lo pone detrás del último de ese equipo. */
  private *add(party: number, { species, level, form, pid, owner, iv = ANY }: Born): Script {
    const count = this.u8(party + this.layout.partyCount);
    const data = new DataView(new ArrayBuffer(NEW_MON.size));
    for (const at of [NEW_MON.key, NEW_MON.pid]) {
      data.setInt32(at, pid ?? ANY, true);
      data.setInt32(at + 4, pid === undefined ? ANY : 0, true);
    }
    data.setInt32(NEW_MON.owner, owner ?? ANY, true);
    data.setUint32(NEW_MON.owner + 4, owner === undefined ? OWNER.notShiny : OWNER.given, true);
    data.setUint16(NEW_MON.species, species, true);
    data.setUint8(NEW_MON.form, form);
    data.setUint16(NEW_MON.level, level, true);
    data.setUint16(NEW_MON.sex, 0xff, true);
    data.setInt16(NEW_MON.nature, pid === undefined ? ANY : pid % 25, true);
    data.setInt8(NEW_MON.ability, pid === undefined ? ANY : 0);
    data.setUint8(NEW_MON.tries, 1);
    for (let stat = 0; stat < 6; stat++) data.setInt16(NEW_MON.ivs + stat * 2, iv, true);
    data.setUint32(NEW_MON.friendship, 0xffff, true);
    this.write(PLACES.mon, new Uint8Array(data.buffer));
    yield* this.call(this.program!.grow, [party, PLACES.mon]);
    const mon = this.slots(party).length === count + 1 ? this.monAt(party + count * 4) : null;
    if (mon?.species !== species || mon.level !== level) throw new GaveUp();
  }

  /** Sube a los que no llegan, sin cambiar de especie. Los movimientos propios de un entrenador se conservan. */
  private *raise({ id, party }: Foe, settings: DuoSettings, level: number | undefined): Script {
    const offset = BOSSES[this.game.version.programId].has(id) ? settings.bosses : settings.trainers;
    if (offset === null || level === undefined) return;
    const { teams } = this.trainers as Trainers;
    const goal = Math.max(1, Math.min(MAX_LEVEL, level + offset));
    const own = teams[id]?.moves ? teams[id].mons.length : 0;
    for (const [i, slot] of this.slots(party).entries()) {
      const mon = this.monAt(slot);
      if (!mon) throw new GaveUp();
      if (mon.level >= goal) continue;
      const at = this.u32(slot);
      yield* this.call(this.code!.addLevels, [at, goal - mon.level]);
      if (i >= own) yield* this.call(this.code!.levelMoves, [at]);
      const raw = pokemon(this.game, slot);
      const healed = raw && editPartyPk6(raw, (data) => data.setUint16(MON_AT.hp, data.getUint16(MON_AT.maxHp, true), true));
      if (!healed || decodePartyPk6(healed)?.level !== goal) throw new GaveUp();
      this.putMon(slot, healed);
    }
  }

  /** Lo que pagan, sin lo que multiplica al final: por el nivel del último de cada uno. */
  private prize = (foes: readonly Foe[], setup: number): number =>
    foes.reduce(
      (sum, { party }, i) =>
        sum + this.u8(this.u32(setup + SETUP.trainers + FOES[i] * 4) + TRAINER_AT.pays) * (this.monAt(this.slots(party).at(-1) ?? 0)?.level ?? 0),
      0,
    );

  private *asChallenged(settings?: DuoSettings, partnerLevel?: number): Script {
    this.wayBack = this.game.memory.checkpoint();
    if (!this.wayBack) throw new GaveUp();
    // Primero saluda el compañero, cuando ya puede oír: lo que le llega antes de unirse se pierde.
    yield* this.until(() => this.scene, JOIN_MS);
    if (this.current!.wild) this.outbox.push(wildPacket(yield* this.meet(this.current!.wild)));
    this.outbox.push(helloPacket(0, this.read(this.event + this.at.setup + SETUP.scene, SCENE_SIZE)!));
    const mine = this.fighterLevel();
    yield* this.convert(settings && { settings, level: mine && partnerLevel ? Math.min(mine, partnerLevel) : undefined });
    yield* this.untilBack();
  }

  private *asPartner(): Script {
    yield* this.takeMap();
    yield* this.follows();
  }

  /** El compañero que también esperaba ante ese miembro de la Liga: su propio combate, y su guion sigue con lo que pase. */
  private *asBeside(): Script {
    this.wayBack = this.game.memory.checkpoint();
    if (!this.wayBack) throw new GaveUp();
    yield* this.follows();
  }

  /** El combate retenido del compañero pasa a ser el del retado. */
  private *follows(): Script {
    this.state = 'fighting';
    yield; // quien lleva los paquetes lo ve ahora, y prepara por dónde mandarlos
    this.outbox.push(helloPacket(1, new Uint8Array(SCENE_SIZE)));
    const scene = yield* this.until(() => this.scene);
    if (this.current!.wild && !this.met) throw new GaveUp(); // va siempre delante del saludo
    yield* this.convert();
    this.write(this.event + this.at.setup + SETUP.scene, scene);
    yield* this.untilBack();
  }

  /** Lo que decide las capturas en el juego del retado, para que en el otro salga lo mismo. */
  private *meet({ species }: DuoWild): Generator<void, WildMet> {
    const setup = this.event + this.at.setup;
    const hour = yield* this.call(this.code!.hour, [1]);
    const owned = pokedex(this.game).caught();
    const situation = this.read(setup + SETUP.situation, SITUATION_SIZE)?.slice();
    if ('unavailable' in owned || !situation) throw new GaveUp();
    return {
      situation,
      marks: this.u32(setup + SETUP.marks) & ~UNSEEN,
      sure: this.u8(setup + SETUP.sure) !== 0,
      power: this.u8(this.u32(setup + SETUP.powers) + POWER_LEVEL),
      hour,
      caught: owned.size,
      had: [owned.has(species[0]), owned.has(species[1])],
    };
  }

  /** Lo del retado, en el juego del compañero: en su preparación, y en lo que contestan nuestras funciones. */
  private take({ situation, marks, sure, power, hour, caught, had }: WildMet, second: number): void {
    const setup = this.event + this.at.setup;
    this.write(setup + SETUP.situation, situation);
    this.w32(setup + SETUP.marks, marks);
    this.write(setup + SETUP.sure, Uint8Array.of(sure ? 1 : 0));
    this.write(PLACES.powers + POWER_LEVEL, Uint8Array.of(power));
    this.box('rollCaught', caught);
    this.box('rollSecond', second);
    this.box('rollHadFirst', had[0] ? 1 : 0);
    this.box('rollHadSecond', had[1] ? 1 : 0);
    this.box('rollHour', hour);
  }

  /** Espera al mapa libre y lo deja quieto con el evento del combate, retenido. Guarda el momento de antes. */
  private *takeMap(): Script {
    const giveUpAt = this.now() + JOIN_MS;
    for (;;) {
      const field = this.deps.field();
      if (this.installed && field && !field.busy) {
        this.wayBack = this.game.memory.checkpoint();
        if (!this.wayBack) throw new GaveUp();
        if (yield* this.makeEvent(field)) return;
        if (!this.wayBack.back()) throw new GaveUp();
        this.wayBack = null;
      }
      if (this.now() > giveUpAt) throw new GaveUp();
      yield;
    }
  }

  /** El mismo combate que el retado, creado por este juego, y retenido. False si entre medias ha empezado otra cosa. */
  private *makeEvent({ events }: MapField): Generator<void, boolean> {
    const [first = STAND_IN, second = first] = this.current!.trainers;
    const data = new Uint8Array(EVENT_DATA.size);
    const view = new DataView(data.buffer);
    view.setUint16(EVENT_DATA.trainer, first, true);
    view.setUint16(EVENT_DATA.other, second, true);
    this.write(PLACES.event, data);
    this.event = yield* this.call(this.program!.make, [this.u32(this.game.version.gamePointer), PLACES.event], { address: events, value: 0 });
    return this.event !== 0 && this.held() && this.box('event') === this.event;
  }

  /** El combate retenido pasa a ser uno de dos consolas contra dos rivales, y sigue. */
  private *convert(harder?: { settings: DuoSettings; level: number | undefined }): Script {
    if (!this.held() || this.box('event') !== this.event) throw new GaveUp(); // se ha cargado un estado de antes
    const setup = this.event + this.at.setup;
    const { trainers, wild } = this.current!;
    const [first, second] = trainers;
    this.oneFoe = second === undefined;
    if (wild) yield* this.putWilds(setup, wild);
    else if (second === undefined) {
      const { teams, previous } = this.trainers as Trainers;
      const alone = !harder || extrasFor(this.game.version.programId, teams, previous, first, harder.settings.difficulty, 6).length === 0;
      const spare = alone ? yield* this.borrow(first) : null;
      yield* this.refill(first, first);
      const [party, other] = FOES.map((seat) => this.partyAt(setup, seat));
      if (spare) {
        this.putMon(party + 4, spare);
        this.write(party + this.layout.partyCount, Uint8Array.of(2));
      }
      for (let i = 0; i < this.layout.partySize; i++) yield* this.call(this.code!.clearMon, [this.u32(other + i * 4)]);
      this.write(other + this.layout.partyCount, Uint8Array.of(0));
    } else yield* this.refill(first, second);
    if (harder && !wild) yield* this.toughen(setup, harder.settings, harder.level);
    yield* this.call(this.program!.convert, [setup, this.side * PARTNER_SEAT]);
    if (wild) yield* this.cleanSlots(setup);
    else this.teamUp(setup);
    this.link();
    this.box('phase', PHASE.fight);
  }

  /** Los dos de enfrente saben que son compañeros. Va detrás de `refill`, que vuelve a poner lo de su ficha. */
  private teamUp(setup: number): void {
    for (const seat of FOES) {
      const ai = this.u32(setup + SETUP.trainers + seat * 4) + TRAINER_AT.ai;
      this.w32(ai, this.u32(ai) | DOUBLES_AI);
    }
  }

  /** Los dos salvajes, en el mismo equipo de enfrente, como los de un entrenador solo. Los que valen son los del retado, que los manda su juego. */
  private *putWilds(setup: number, { species }: DuoWild): Script {
    if (this.side === 0) {
      const party = this.partyAt(setup, FOES[0]);
      const first = pokemon(this.game, party);
      // El mismo dueño que le ha puesto el juego al primero: de él depende que sea variocolor.
      let owner = 0;
      if (!this.second || !first || !editPartyPk6(first, (data) => void (owner = data.getUint32(MON_AT.owner, true)))) throw new GaveUp();
      return yield* this.add(party, { ...this.second, owner });
    }
    yield* this.call(this.program!.wild, [this.event, this.u32(this.game.version.gamePointer)]);
    for (const one of species) yield* this.add(this.partyAt(setup, FOES[0]), { species: one, level: 1, form: 0 });
    this.take(this.met!, species[1]);
  }

  /** Los huecos de un equipo nuevo no están vacíos del todo, y así no los admite el otro (`isSafe`). */
  private *cleanSlots(setup: number): Script {
    for (const seat of FOES) {
      const party = this.partyAt(setup, seat);
      for (const slot of this.allSlots(party).slice(this.slots(party).length)) yield* this.call(this.code!.clearMon, [this.u32(slot)]);
    }
  }

  /** Los rivales del retado, con los ajustes. El otro juego los recibe ya así. El premio es el de antes. */
  private *toughen(setup: number, settings: DuoSettings, level: number | undefined): Script {
    const foes = this.current!.trainers.map((id, i) => ({ id, party: this.partyAt(setup, FOES[i]) }));
    const before = this.prize(foes, setup);
    for (const foe of foes) yield* this.grow(foe, settings, this.oneFoe ? 6 : 3);
    for (const foe of foes) yield* this.raise(foe, settings, level);
    const after = this.prize(foes, setup);
    if (after <= before) return;
    const times = new Float32Array(Uint32Array.of(this.u32(setup + SETUP.prizeTimes)).buffer)[0];
    // El juego se queda con la parte entera: un pelo por encima, para que no falte una moneda.
    this.write(setup + SETUP.prizeTimes, new Uint8Array(Float32Array.of(((times * before) / after) * (1 + 2 ** -22)).buffer));
  }

  private *refill(first: number, second: number): Script {
    yield* this.call(this.program!.refill, [this.event, this.u32(this.game.version.gamePointer), first, second]);
  }

  /** Un entrenador solo lleva los dos puestos de su lado. Si no tiene más que un Pokémon, se le presta otro parecido, de otro entrenador. */
  private *borrow(trainer: number): Generator<void, Uint8Array | null> {
    const { teams, previous } = this.trainers as Trainers;
    if (teams[trainer]?.mons.length !== 1) return null;
    const spare = spareFor(teams, previous, trainer);
    if (!spare) throw new GaveUp();
    yield* this.refill(trainer, spare.trainer);
    const mon = pokemon(this.game, this.partyAt(this.event + this.at.setup, FOES[1]) + spare.slot * 4);
    if (!mon || !decodePartyPk6(mon)) throw new GaveUp();
    return mon;
  }

  /** Espera a que acabe el combate y a saber cómo, y suelta el evento para que el juego lo cierre. */
  private *untilBack(): Script {
    const before = this.team() ?? [];
    while (this.box('settling') === 0) {
      if (this.box('phase') !== PHASE.fight) throw new GaveUp(); // se ha cargado un estado de antes
      yield;
    }
    const setup = this.event + this.at.setup;
    const { wild } = this.current!;
    let caught: Uint8Array | null = null;
    if (this.side === 0) {
      const result = this.u8(setup + SETUP.result);
      // De unos salvajes también se puede huir, o capturar a uno.
      this.won = wild ? result !== RESULT.lost && result !== RESULT.drawn : result === RESULT.won;
      if (wild && result === RESULT.caught) caught = this.sendCaught(setup);
      this.outbox.push(endPacket(this.won));
    }
    const won = yield* this.until(() => this.won, END_MS);
    // Desde aquí el combate cuenta, aunque el otro se vaya.
    this.settled = true;
    if (this.side === 1) {
      this.write(setup + SETUP.result, Uint8Array.of(won ? RESULT.won : RESULT.lost));
      if (wild && won) caught = this.keepCaught(setup, wild);
      // Su juego creía haber ganado, y tenía preparado el premio.
      if (!won) this.w32(setup + SETUP.money, -this.loss());
    }
    // Sin un guion que lo haga, es el propio evento el que lleva al Centro Pokémon.
    if (!won && this.u32(this.event + EVENT.script) === 0) this.write(this.event + EVENT.goesHome, Uint8Array.of(1));
    const exp = yield* this.pay(this.partyAt(setup, 0), before);
    if (won) this.keepOneUp(setup);
    const prize = won ? Math.max(0, this.u32(setup + SETUP.money) | 0) : 0;
    this.unlink();
    this.box('settled', 1);
    // Al soltarlo, el evento acaba por su cuenta: la escena del retado puede traer otro combate, y también se retiene.
    const [event, over] = [this.event, this.now() + CALL_MS];
    while (this.box('phase') === PHASE.fight && this.box('event') === event && this.now() < over) yield;
    this.wayBack = null;
    this.finish(won ? 'won' : 'lost', prize, exp, caught);
  }

  /** En el juego del retado, lo capturado: el suyo lo guarda su juego después. El del compañero va a su partida, y aquí se queda en una victoria. */
  private sendCaught(setup: number): Uint8Array | null {
    const mon = pokemon(this.game, this.partyAt(setup, FOES[0]) + this.u8(setup + SETUP.result + 1) * 4);
    if (!mon || !decodePartyPk6(mon)) return null;
    if (this.thrower !== PARTNER_SEAT) return mon;
    this.outbox.push(caughtPacket(mon));
    this.write(setup + SETUP.result, Uint8Array.of(RESULT.won, NOT_CAUGHT));
    return null;
  }

  /** En el del compañero: su combate acaba como si lo hubiera capturado él, y su juego hace lo demás. */
  private keepCaught(setup: number, { species }: DuoWild): Uint8Array | null {
    const mon = this.prey && decodePartyPk6(this.prey);
    const i = mon ? species.indexOf(mon.species) : -1;
    if (!mon || i < 0) return null;
    this.putMon(this.partyAt(setup, FOES[0]) + i * 4, this.prey!);
    this.write(setup + SETUP.result, Uint8Array.of(RESULT.caught, i));
    return this.prey;
  }

  /**
   * Da a cada uno lo apuntado, en el equipo del combate: después, el juego mira quién evoluciona y lo copia a la partida. Desde aquí el
   * combate cuenta: si el juego no contesta, se sigue con lo que haya.
   */
  private *pay(party: number, before: readonly Member[], raw = this.gains()): Generator<void, NonNullable<DuoOutcome['exp']>> {
    const paid: NonNullable<DuoOutcome['exp']> = [];
    const gains = new DataView(raw.buffer);
    try {
      for (const [i, { mon }] of before.entries()) {
        const at = i * GAIN.size;
        const exp = gains.getUint32(at, true);
        const slots = this.slots(party);
        const mine = (slot: number | undefined) => slot !== undefined && this.monAt(slot)?.pid === mon.pid;
        const slot = mine(slots[i]) ? slots[i] : slots.find(mine);
        if (exp === 0 || slot === undefined) continue;
        const evs = Array.from({ length: 6 }, (_, k) => gains.getUint16(at + GAIN.evs + k * 2, true));
        const got = yield* this.raiseMine(slot, exp, evs);
        if (got) paid.push(got);
      }
    } catch (err) {
      if (!(err instanceof GaveUp)) throw err;
    }
    return paid;
  }

  private gains = (): Uint8Array<ArrayBuffer> => this.read(PLACES.gains, this.layout.partySize * GAIN.size)!.slice();

  /** Uno de los de este jugador gana eso, hasta su tope: sube de nivel y aprende lo de cada nivel que sube. */
  private *raiseMine(slot: number, exp: number, evs: readonly number[]): Generator<void, { name: string; exp: number; level?: number } | null> {
    const cap = this.deps.cap();
    const was = this.memberAt(slot);
    if (!was || (cap !== null && was.mon.level >= cap)) return null;
    const trained = editPartyPk6(pokemon(this.game, slot)!, (data) => addEvs(data, evs));
    if (!trained) throw new GaveUp();
    this.putMon(slot, trained);
    const at = this.u32(slot);
    yield* this.call(this.code!.setExp, [at, was.exp + exp]);
    if (cap !== null && (this.monAt(slot)?.level ?? 0) >= cap) {
      this.putMon(slot, trained);
      yield* this.call(this.code!.addLevels, [at, cap - was.mon.level]); // justo al principio de ese nivel
    }
    const now = this.memberAt(slot);
    if (!now) throw new GaveUp();
    const { name, level } = { name: was.mon.nickname, level: now.mon.level };
    // El juego le sube los PS lo que suben los máximos, también a uno debilitado, que volvería en sí.
    const hp = was.mon.hp > 0 ? Math.max(1, Math.min(now.mon.maxHp, was.mon.hp + now.mon.maxHp - was.mon.maxHp)) : 0;
    const settled = editPartyPk6(pokemon(this.game, slot)!, (data) => data.setUint16(MON_AT.hp, hp, true));
    if (settled) this.putMon(slot, settled);
    if (level > was.mon.level) yield* this.learnUpTo(slot, was.mon.level, level);
    return now.exp > was.exp ? { name, exp: now.exp - was.exp, ...(level > was.mon.level ? { level } : {}) } : null;
  }

  /** Lo que aprende de un nivel a otro. Lo que no le cabe lo decide el jugador. */
  private *learnUpTo(slot: number, from: number, to: number): Script {
    const { pid, nickname, species, form } = this.monAt(slot)!;
    let list: Awaited<ReturnType<DuelDeps['learns']>> | undefined;
    this.deps.learns(species, form).then(
      (read) => (list = read),
      () => (list = null),
    );
    const until = this.now() + CALL_MS;
    while (list === undefined && this.now() < until) yield;
    for (const { id, level } of list ?? []) {
      if (level <= from || level > to) continue;
      const knows = this.monAt(slot)?.moves.map((m) => m.id) ?? [];
      if (knows.includes(id)) continue;
      if (knows.length < 4) yield* this.call(this.code!.setMove, [this.u32(slot), knows.length, id]);
      else if (!this.toLearn.some((m) => m.pid === pid && m.move === id)) this.toLearn.push({ pid, name: nickname, move: id, knows });
    }
  }

  /** Le enseña el que ha dicho el jugador, con el mapa libre. Si entre medias empieza otra cosa, se vuelve a probar después. */
  private *teach(wanted: { pid: number; move: number; instead: number }): Script {
    const { pid, move, instead } = wanted;
    const slotOf = () => {
      const party = this.liveParty();
      return party ? this.slots(party).find((slot) => this.monAt(slot)?.pid === pid) : undefined;
    };
    try {
      let field = this.deps.field();
      while (!field || field.busy) {
        yield;
        field = this.deps.field();
      }
      const slot = slotOf();
      if (slot !== undefined) {
        yield* this.call(this.code!.setMove, [this.u32(slot), instead, move], { address: field.events, value: 0 });
        if (this.monAt(slot)?.moves[instead]?.id !== move) return;
      }
      this.taught.splice(this.taught.indexOf(wanted), 1); // ya lo sabe, o ya no está en el equipo
    } catch (err) {
      if (!(err instanceof GaveUp)) throw err;
    }
  }

  /** Se puede ganar sin nadie en pie, si los tuyos han caído y tu pareja ha seguido: el juego no sabe volver al mapa así. */
  private keepOneUp(setup: number): void {
    const party = this.partyAt(setup, 0);
    const mons = this.slots(party).map((slot) => pokemon(this.game, slot));
    const known = mons.map((raw) => raw && decodePartyPk6(raw));
    const first = known.findIndex((mon) => mon && !mon.egg);
    if (first < 0 || known.some((mon) => mon && !mon.egg && mon.hp > 0)) return;
    const up = editPartyPk6(mons[first]!, (data) => data.setUint16(MON_AT.hp, 1, true));
    if (up) this.putMon(party + first * 4, up);
  }

  /** Lo que cuesta perder: por el nivel del más fuerte y las medallas. */
  private loss(): number {
    const data = this.u32((started(this.game) as number) + this.layout.gameData);
    const badges = this.u8(data + this.layout.story.blocks.misc.memory + this.layout.story.badges)
      .toString(2)
      .replaceAll('0', '').length;
    return this.strongest() * LOSS[Math.min(badges, LOSS.length - 1)];
  }

  private finish(result: DuoOutcome['result'], prize = 0, exp: NonNullable<DuoOutcome['exp']> = [], caught: Uint8Array | null = null): void {
    const { trainers, names } = this.current ?? { trainers: [], names: [] };
    const levels = exp.flatMap(({ name, level }) => (level === undefined ? [] : [{ name, level }]));
    const name = caught && decodePartyPk6(caught)?.nickname;
    this.ended = { result, trainers, names, prize, levels, ...(exp.length ? { exp } : {}), ...(name ? { caught: [name] } : {}) };
    this.reset();
  }

  private reset(): void {
    this.state = 'idle';
    this.current = null;
    this.script = null;
    this.wayBack = null;
    this.linked = this.settled = this.oneFoe = false;
    this.inbox = [];
  }

  // ---- La partida y el combate

  private held = (): boolean => this.program !== null && this.box('phase') === PHASE.held;

  /** Lo manda el otro: un número fuera de la tabla haría que el juego leyera fuera de su archivo. */
  private canLoad({ wild, trainers }: DuoChallenge): boolean {
    const { trainers: rom } = this;
    if (typeof rom !== 'object' || !rom) return false;
    const exists = (id: number) => (rom.teams[id]?.mons.length ?? 0) > 0;
    if (wild) return trainers.length === 0 && wild.species.length === 2 && wild.species.every((n) => n >= 1 && n <= MAX_SPECIES_GEN6) && exists(STAND_IN);
    return trainers.length >= 1 && trainers.length <= FOES.length && trainers.every(exists);
  }

  /** Quiénes retan, sin repetir. */
  private trainersOf(setup: number): { id: number; name: string }[] {
    const all = FOES.map((seat) => this.u32(setup + SETUP.trainers + seat * 4))
      .filter((at) => at !== 0)
      .map((at) => {
        const text = follow(this.game, this.u32(at + TRAINER_AT.name) + this.layout.battle.string);
        const units = text ? this.read(text, NAME_MAX * 2) : null;
        const name = units ? String.fromCharCode(...new Uint16Array(units.slice().buffer)).replace(/\0.*$/s, '') : '';
        return { id: this.u32(at + TRAINER_AT.id), name };
      });
    return all.filter(({ id }, i) => id !== 0 && all.findIndex((t) => t.id === id) === i);
  }

  /** El equipo de esta partida, o null si aún no la hay. */
  private team(): Member[] | null {
    const party = this.liveParty();
    return party ? this.membersOf(party) : null;
  }

  private liveParty(): number | null {
    const at = started(this.game);
    return typeof at === 'number' ? follow(this.game, at + this.layout.party) : null;
  }

  /** El nivel del más alto del equipo, sin los huevos. */
  private strongest = (): number => Math.max(0, ...(this.team() ?? []).map(({ mon }) => (mon.egg ? 0 : mon.level)));

  /** Los entrenadores de enfrente, tal como los ha preparado el juego. */
  private foesOf = (setup: number): Foe[] =>
    FOES.flatMap((seat) => {
      const [trainer, party] = [this.u32(setup + SETUP.trainers + seat * 4), this.partyAt(setup, seat)];
      const id = trainer && this.u32(trainer + TRAINER_AT.id);
      return id && party ? [{ id, party }] : [];
    });

  private partyAt = (setup: number, seat: number): number => this.u32(setup + SETUP.parties + seat * 4);
  private slots = (party: number): number[] =>
    Array.from({ length: Math.min(this.u8(party + this.layout.partyCount), this.layout.partySize) }, (_, i) => party + i * 4);
  private allSlots = (party: number): number[] => Array.from({ length: this.layout.partySize }, (_, i) => party + i * 4);
  private monAt(slot: number): PartyMon | null {
    const raw = pokemon(this.game, slot);
    return raw && decodePartyPk6(raw);
  }
  private memberAt = (slot: number): Member | null => this.membersIn([slot])[0] ?? null;
  private membersOf = (party: number): Member[] => this.membersIn(this.slots(party));
  private membersIn(slots: readonly number[]): Member[] {
    return slots.flatMap((slot) => {
      const raw = pokemon(this.game, slot);
      const mon = raw && decodePartyPk6(raw);
      let exp = 0;
      if (mon) editPartyPk6(raw, (data) => void (exp = data.getUint32(MON_AT.exp, true)));
      return mon ? [{ mon, exp }] : [];
    });
  }

  /** Cambia un Pokémon por otro, en el mismo objeto. */
  private putMon(slot: number, raw: Uint8Array): void {
    const { data, battle, dataSize } = this.layout.pokemon;
    const at = this.u32(slot);
    this.write(this.u32(at + data), raw.subarray(0, dataSize));
    this.write(this.u32(at + battle), raw.subarray(dataSize));
  }

  // ---- Hablar con el juego

  private *until<T>(get: () => T | null, ms = HELLO_MS): Generator<void, T> {
    const limit = this.now() + ms;
    for (;;) {
      const value = get();
      if (value !== null) return value;
      if (this.now() > limit) throw new GaveUp();
      yield;
    }
  }

  /** Pide al juego que llame a una función, y espera a lo que contesta. El buzón es también el de los amigos del mapa. */
  private *call(func: number, args: readonly number[], onlyIf?: GameCall['onlyIf']): Generator<void, number> {
    const caller = this.caller!;
    const limit = this.now() + CALL_MS;
    while (!caller.start({ func, args, ...(onlyIf ? { onlyIf } : {}) })) {
      if (this.now() > limit) throw new GaveUp();
      yield;
    }
    do yield;
    while (caller.running() && this.now() <= limit);
    const result = caller.result();
    if (result === null) throw new GaveUp();
    return result;
  }

  private box(field: Field, value?: number): number {
    if (value !== undefined && this.u32(boxAt(field)) !== value >>> 0) this.w32(boxAt(field), value);
    return value ?? this.u32(boxAt(field));
  }

  private read = (address: number, length: number): Uint8Array | null => bytes(this.game, address, length);
  private write = (address: number, data: Uint8Array): void => void this.game.memory.write(this.game.region, address, data);
  private writeCode = (pieces: readonly MemoryPiece[]): boolean => this.game.memory.writeCode(this.game.region, pieces);
  private u8 = (address: number): number => this.read(address, 1)?.[0] ?? 0;
  private u32 = (address: number): number => this.game.memory.read(this.game.region, { address, length: 4 })?.u32(address) ?? 0;
  private w32 = (address: number, value: number): void => this.write(address, words(value));
}
