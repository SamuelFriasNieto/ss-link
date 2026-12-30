// Un combate de la historia en pareja (ADR 0038): pone el código en el juego, retiene el combate, lo convierte en uno de
// dos conectados contra dos entrenadores, y deja cada partida con lo suyo. Los pasos van en guiones (generadores) que
// avanzan un poco en cada fotograma: cada llamada a una función del juego tarda al menos uno en volver.
import { patches } from '../patterns';
import { type DuoProgram, hasWildDuo, type WildDuoProgram } from '../game';
import { type Memory, type MemoryPiece, type MemoryView, type Unavailable, unavailable } from '@ss-link/core';
import { playerScreens, type ScreenPatch } from './player-screens';
import {
  type PlayerBattle,
  type BattleResult,
  parseWirePokemon,
  toWire,
  fromWire,
  extras,
  decodePartyPk4,
  decodeText4,
  monOrigin,
  type DuoBattle,
  type DuoSettings,
  type DuoChallenge,
  type DuoIntro,
  type DuoMove,
  type DuoOutcome,
  type DuoPacket,
  type DuoPhase,
  type PartyMon,
} from '@ss-link/family-pokemon';
import { CALLER_SIZE, CodeFinder, freeMemory, type GameCaller, inRam, type Overlay } from '@ss-link/system-nds';
import { CODE_PART } from '../overworld/game-code';
import type { FieldWatch } from '../overworld/field-watch';
import { type BattleCode, findBattleCode, findPokedexGetter, findWildCode, FRONTIER_CHECKS, unpackCode, unpackWild, type WildCode } from './functions';
import { addBalls, refundsFor } from './bag';
import { type CatchSites, catchPatches, findCatchSites, findRoomSite, roomPatch } from './catch';
import { type Fighter, Gains, type Yield } from './gains';
import { MAX_MONEY, prizeFor } from './prize';
import { type Move, Relief } from './relief';
import {
  BLOCK_SIZE,
  BOX,
  buildProgram,
  CALL,
  CATCH,
  COMPANION_TYPE,
  DUO_TYPE,
  FOUND,
  GAIN,
  isOurs,
  MAX_ARGS,
  MAX_MISSED,
  MON,
  PARTY,
  PHASE,
  type Program,
  MAX_CATCHES,
  MAX_THROWS,
  OV,
  REPLACED_FUNCTIONS,
  STAMP_AT,
  TASK,
  TEAM,
  TICK_PRIORITY,
  TRAINER_SIZE,
  TYPE,
} from './program';
import { StandIn } from './stand-in';
import { spareFor, type TrainerTeam } from './trainers';
import { secondWild, type Wild, type WildSlots } from './wild';
import { aheadOf, seatOf } from './league';
import type { DuoTables } from './tables';
import { flagsAt } from '../story/story';
import { type GamePacket, isSafe, PACKET, readOut, takeIn } from './wire';
import type { Texts } from '../texts';

const PARTY_SIZE = PARTY.mons + PARTY.max * PARTY.mon;
/** El monte de memoria que el juego usa para la conexión, dentro de cuál y su tamaño; y el del mapa. */
const LINK_HEAP = { id: 15, parent: 3, size: 0x7080 };
const FIELD_HEAP = 11;
/** El modo de reglas que usa el juego para cuatro combatientes. */
const FOUR_PLAYERS = 14;
/** Cuántas cajas tiene el PC: `PCStorage_FindFirstBoxWithEmptySlot` da este número si no hay sitio. */
const BOXES = 18;
/** En el entorno de un encuentro (`Encounter` y `WildEncounter`, de pret), la entrada y la música que ha elegido el juego. */
const INTRO_AT = { transition: 4, music: 8 };
/** Los salvajes en pareja: sin `TRAINER`, que hace rebotar las Balls (ADR 0050). */
const WILD_DUO_TYPE = DUO_TYPE & ~TYPE.trainer;
/** Cómo crea el juego un salvaje: IV al azar. Y los datos que se le cambian después (`MON_DATA_*`). */
const RANDOM_IVS = 0x20;
const MON_DATA = { otId: 7, form: 112 };
const NATURES = 25;
const UNOWN = 201;
const WON = 1;
/** Lo que el juego no cuenta como ganar (`IsBattleResultWin`). */
const LOST = 2;
const DRAW = 3;
const MAX_SPECIES = 493;
/** En la tabla de paquetes, el combate en marcha; y en él, sus Pokémon en el campo. */
const COMMANDS_OWNER = 8;
const BATTLERS = 0x34;
/** En un entrenador: su clase, si siempre saca dos a la vez, y su nombre. */
const TRAINER = { class: 1, pair: 0x10, name: 0x14, nameChars: 8 };

/** Fotogramas del juego entre un «todos han llegado» y lo siguiente. */
const PAUSE_BEATS = 2;
/** Si el código no da señales en este tiempo con el mapa en marcha, es que ya no está. */
const SILENCE_MS = 3000;
/**
 * Al salir un salvaje fuera de las matas del Pokéradar, el juego borra la cadena y después lo crea, que puede llevarle más de un
 * fotograma, y empieza la tarea que se retiene: hasta entonces parece que no había cadena.
 */
const CHAIN_GRACE = 30;
/** Cada cuánto se mira si queda alguien que pueda luchar. */
const CHECK_MS = 1000;
/** Cuánto espera el compañero a que su mapa quede libre. */
const JOIN_MS = 60_000;
/** Cuánto puede tardar el juego en hacer algo que se le pide con el combate parado. */
const CALL_MS = 10_000;
/** Cuánto se espera a que el equipo se lea entero: el juego suele tener a uno a medio descifrar en uno de cada dos fotogramas. */
const READ_MS = 1000;

export interface DuelDeps {
  /** Los números de su programa y sus tablas. */
  program: DuoProgram;
  tables: DuoTables;
  texts: Texts;
  memory: Memory;
  region: string;
  watch: FieldWatch;
  /** Para poner en marcha el código la primera vez. */
  caller: GameCaller;
  /** Dónde están el equipo y la ficha en la partida, o null si no hay partida. */
  save(): { party: number; profile: number } | null;
  /** Lo que da cada especie al debilitarla, de la ROM. Null si no se puede leer. */
  yields(): Promise<ReadonlyMap<number, Yield> | null>;
  /** Especie anterior y nivel mínimo para mantener la evolución. */
  previous(): Promise<ReadonlyMap<number, { species: number; level: number }> | null>;
  /** Los equipos de los entrenadores, de la ROM. Null si no se pueden leer. */
  teams(): Promise<readonly (TrainerTeam | null)[] | null>;
  /** Qué parte de la experiencia ganan los que no se enfrentan a un rival (ADR 0044). */
  percent?: () => number;
  expRoom?: (species: number, level: number, exp: number) => number | undefined;
  /** De qué huecos salen los salvajes al andar en ese mapa en marcha: de ahí sale el segundo (`wild/wild-encounters.ts`). */
  slots?: (field: number) => WildSlots | null;
  /** El repelente constante no deja salir a ninguno (ADR 0065): tampoco se une a los de la pareja. */
  noWild?: () => boolean;
  random?: () => number;
  /** El código de combate de la ROM (`battleOverlay`), para poder capturar en los salvajes en pareja (ADR 0050). */
  battleCode?: () => Promise<Overlay | null>;
  /** El de la mochila (`bagOverlay`), para que «sin sitio, no se lanza» mire la partida. */
  bagCode?: () => Promise<Overlay | null>;
  /** El mapa en el que está el jugador, o null si no se sabe: dice si va por la Liga (ADR 0057). */
  mapId?: () => number | null;
  now?: () => number;
}

type Script = Generator<void, void>;
class GaveUp extends Error {}

/** Cuántos fondos (`BattleBg`) y suelos (`Terrain`) de combate tiene el juego, de pret. */
const BACKGROUNDS = 23;
const TERRAINS = 23;

const knownScene = (scene: number): boolean => (scene & 0xff) < BACKGROUNDS && scene >>> 8 < TERRAINS;

export class Duel implements DuoBattle {
  private readonly now: () => number;
  /** Los números que solo usan los salvajes en pareja y los retos, o null si aún no se saben en este programa: allí no se ofrecen. */
  private readonly wildData: WildDuoProgram | null;
  private code: BattleCode | null = null;
  /** Las funciones de los salvajes en pareja, o null si esta versión no las tiene. */
  private wildCode: WildCode | null = null;
  /** La pareja está cerca y puede unirse a un salvaje. */
  private nearWild = false;
  /** El segundo salvaje que se ha elegido para el combate retenido. */
  private second: (Wild & { form: number }) | null = null;
  /** Dónde se cambia el código de combate para capturar, o null si en esta versión no se puede. */
  private catchSites: CatchSites | null = null;
  /** Dónde cuenta la mochila el equipo, y lo que tiene ahí el juego. */
  private roomSite: { at: number; game: Uint8Array } | null = null;
  /** Ya se ha cambiado en este combate. */
  private catching = false;
  /** Los errantes de la partida (para el Repelente): se piden una vez al juego, con el mapa libre. */
  private roamers: number | null = null;
  /** `Save_Pokedex_Get`, o null si no se encuentra. */
  private pokedexGet: number | null = null;
  /** De los salvajes en pareja: los dos salvajes tal como empezaron (los dos se apuntan como vistos), las cajas del PC, cuántos
   * capturados del compañero se le han mandado ya, y lo que le ha llegado al compañero. */
  private foes: Uint8Array[] = [];
  private storage = 0;
  private sentCatches = 0;
  private caughtForMe: Uint8Array[] = [];
  /** Las Balls: cuántas lanzadas ya se han mirado, cuáles del compañero se han devuelto, y lo que debe el compañero. */
  private sentThrows = 0;
  private readonly backs = new Set<number>();
  private owedBalls: number[] = [];
  /** El bolsillo de Balls del retado al empezar: para saber cuáles le quitó de verdad su juego. */
  private ballsAtStart: Uint8Array | null = null;
  private missing: string[] | null = null;
  private program: Program | null = null;
  /** Ya se ha pedido al juego que ponga en marcha el código. */
  private started = false;
  private heard = { beats: 0, at: -Infinity };
  private partner = false;
  /** Los ajustes de los combates que acaban a solas (#119), o null: el juego tal cual. */
  private solo: DuoSettings | null = null;
  /** Si se puede luchar: descifrar el equipo cuesta, y no hace falta en cada fotograma. */
  private checked = { at: -Infinity, able: false };

  /** `solo`: se aplican los ajustes a solas al combate retenido, y luego sigue el del juego. Fuera se ve como `fighting`. */
  private state: DuoPhase | 'solo' = 'idle';
  private current: DuoChallenge | null = null;
  private script: Script | null = null;
  private side = 0;
  private inbox: GamePacket[] = [];
  private outbox: GamePacket[] = [];
  /** Lo que ha salido y aún no ha vuelto: si el otro se va, no volverá. */
  private flying: GamePacket[] = [];
  private pausedAt: number | null = null;
  private battlers = false;
  /** Ya se ha mirado la pantalla táctil en este combate. */
  private touchScreen = false;
  /** Los huecos de los que luchan, tal como estaban al empezar. */
  private fought: number[] = [];
  /** Los huecos de los que se quedan fuera y podrían ganar algo, y los que de momento lo ganan. */
  private rest: number[] = [];
  private joined: number[] = [];
  private before: { party: Uint8Array; profile: Uint8Array } | null = null;
  private ended: DuoOutcome | null = null;
  private gone = false;
  /** Lo que hay que volver a escribir si el retado abandona antes de empezar. */
  private undo: MemoryPiece[] | null = null;
  /** El juego ha preparado la conexión y hay que soltarla. */
  private linked = false;
  private yields: ReadonlyMap<number, Yield> | 'reading' | 'none' | null = null;
  private previous: Awaited<ReturnType<DuelDeps['previous']>> = null;
  private teams: readonly (TrainerTeam | null)[] = [];
  private gains: Gains | null = null;
  /** La experiencia que se ha dejado al juego para cada uno, en el orden de `[...fought, ...joined]`. */
  private written: number[] = [];
  private prize = 0;
  /** Contra un entrenador solo: quién cambia de lado, y los que faltan por mover. */
  private relief: Relief | null = null;
  private readonly moving: Move[] = [];
  private readonly toLearn: DuoMove[] = [];
  /** Lo que queda por hacer con el mapa libre. */
  private readonly chores: (() => Script)[] = [];
  private standIn = new StandIn();
  /** Siendo el compañero: el momento de antes de unirse, para volver a él si el retado se va. */
  private wayBack: { back(): boolean } | null = null;
  /**
   * El compañero lucha desde su propio combate retenido, ante el mismo miembro de la Liga que el retado (ADR 0057): su guion
   * recibe el resultado, y si algo falla o el retado se va, pelea ese combate a solas.
   */
  private beside = false;

  private screens: ScreenPatch[] | null = null;
  private contest: {
    wager: number;
    rival?: (PartyMon | null)[];
    double: boolean;
    prepared: boolean;
    started: boolean;
    patched: boolean;
    closing?: boolean;
    forced?: { result: 'won' | 'lost'; frames: number; at: number };
  } | null = null;
  // null cancela la reserva. undefined indica que no hay restauración pendiente.
  private pendingReturn: BattleResult | null | undefined;
  private result: BattleResult | null = null;

  readonly player: PlayerBattle = {
    status: () => {
      if (this.pendingReturn === null) this.rollbackContest(null);
      if (this.screens) this.load();
      if (this.screens && !this.contest && this.state === 'idle') this.keepAlive(true);
      const save = this.deps.save();
      const fighters = this.able().length;
      const field = this.deps.watch.read();
      // En el Subsuelo el juego ya tiene abierta su propia conexión con otras consolas.
      const underground = field && this.deps.program.undergroundMaps?.includes(field.map);
      const free =
        this.screens &&
        this.started &&
        save &&
        fighters &&
        !this.script &&
        this.phase() === 'idle' &&
        field?.busy === false &&
        this.box('phase') === PHASE.idle;
      return {
        rules: this.deps.program.rules,
        format: 'pk4',
        money: save ? this.u32(save.profile + this.deps.program.profile.money) : 0,
        fighters,
        busy: underground ? this.deps.texts.underground : free ? null : this.deps.texts.battleBusy,
      };
    },
    reserve: () => {
      if (this.player.status().busy) return null;
      const save = this.deps.save();
      const party = save && this.read(save.party, PARTY_SIZE);
      if (!party) return null;
      const count = new DataView(party.buffer, party.byteOffset).getUint32(PARTY.count, true);
      if (!count || count > PARTY.max) return null;
      const team = Array.from({ length: count }, (_, i) => toWire(party.slice(PARTY.mons + i * PARTY.mon, PARTY.mons + (i + 1) * PARTY.mon)));
      if (!team.every(parseWirePokemon)) return null;
      this.result = null;
      this.clearPackets();
      this.state = 'joining';
      this.contest = { wager: 0, double: false, prepared: false, started: false, patched: false };
      this.box('armed', 0);
      this.box('armedWild', 0);
      this.script = this.asPartner();
      this.advance(this.script);
      return this.contest ? team : null;
    },
    prepare: (side, options, rival) => {
      const match = this.contest;
      if (!match || match.prepared || (options.exp && !(this.yields instanceof Map)) || !rival.length || rival.length > PARTY.max) return false;
      const save = this.deps.save();
      const { wager } = options;
      if (!save || !Number.isInteger(wager) || wager < 0 || wager > MAX_MONEY || wager > this.u32(save.profile + this.deps.program.profile.money)) return false;
      const needed = options.double ? 2 : 1;
      if (this.able().length < needed || !rival.every((w) => w.format === 'pk4' && parseWirePokemon(w))) return false;
      const opponents = rival.map((w) => decodePartyPk4(fromWire(w)));
      const able = opponents.filter((m) => m && !m.egg && m.hp > 0);
      if (able.length < needed) return false;
      this.side = side;
      if (options.exp) match.rival = opponents;
      match.wager = wager;
      match.double = options.double;
      match.prepared = true;
      return true;
    },
    cancel: () => {
      if (this.contest && !this.contest.started) this.rollbackContest(null);
    },
    start: () => {
      if (this.contest?.prepared) this.contest.started = true;
    },
    exchange: (received) => {
      if (this.pendingReturn !== undefined) {
        this.rollbackContest(this.pendingReturn);
        return [];
      }
      if (!this.contest?.started) return [];
      const { forced } = this.contest;
      if (forced) {
        // Si el 22 interrumpe una animación, el juego puede quedarse en negro.
        // Limitar la espera a cuatro segundos de juego y recuperar el mapa. Colgado, cada fotograma puede tardar más de un
        // segundo: cuenta por los que habrían pasado, con un segundo como mucho por si la app estaba en pausa.
        const now = this.now();
        forced.frames += Math.max(1, Math.min(60, Math.round((now - forced.at) * 0.06)));
        forced.at = now;
        if (forced.frames >= 240 && this.box('settled') !== 1) {
          this.rollbackContest(forced.result);
          return [];
        }
      } else {
        if (received.some((p) => !isSafe(p) || p.type > PACKET.lastOwn || (p.type >= PACKET.firstFoes && p.type < PACKET.lastOwn))) {
          this.rollbackContest('draw');
          return [];
        }
        for (const packet of received) this.gains?.see(packet);
        if (received.length) this.writeGains();
        this.inbox.push(...received);
      }
      if (this.script) this.advance(this.script);
      if (!this.contest || !this.box('active')) return [];
      if (this.screens!.every((p) => this.matches(p.address, p.original))) {
        if (!this.deps.memory.writeCode(this.deps.region, this.screens!)) {
          this.rollbackContest('draw');
          return [];
        }
        this.contest.patched = true;
      }
      this.collect();
      // Sin sala, el servidor necesita recibir su propio 22.
      if (forced) this.inbox.push(...this.outbox.filter((p) => p.type === PACKET.close));
      this.deliver();
      return this.outbox.splice(0);
    },
    surrender: () => this.endContest('lost'),
    opponentLeft: () => this.endContest('won'),
    outcome: () => this.result,
  };

  private endContest(result: 'won' | 'lost'): void {
    const match = this.contest;
    if (!match?.started || match.closing || this.box('phase') === PHASE.done || match.forced || this.pendingReturn !== undefined) return;
    // Ya hay resultado. La otra consola puede volver al mapa antes de que acabe la evolución local.
    if (this.gains && this.box('settled') === 1) return;
    const commands = this.u32(this.code!.commandsPointer);
    const battle = commands && this.u32(commands + COMMANDS_OWNER);
    const { battleResult, battleServer } = this.deps.program;
    // `battleServer` es un byte: 1 en la consola que decide el combate.
    if (
      !this.box('active') ||
      !inRam(battle) ||
      !inRam(battle + battleResult + 3) ||
      !this.hasBattlers(commands) ||
      (this.u32(battle + battleServer) & 255) !== 1 - this.side
    ) {
      return this.rollbackContest(result);
    }
    // El servidor ejecuta el turno. TRY_FLEE evita los guiones y hace que emita el 22.
    // Al cliente hay que entregárselo como si lo hubiera mandado el servidor.
    match.forced = { result, frames: 0, at: this.now() };
    this.w32(battle + battleResult, 0x80 | (result === 'won' ? 1 : LOST));
    this.inbox = [];
    if (this.side === 1) this.inbox.push({ from: 0, type: PACKET.close, data: new Uint8Array() });
  }

  private matches(address: number, bytes: Uint8Array): boolean {
    return this.read(address, bytes.length)?.every((v, i) => v === bytes[i]) ?? false;
  }

  private rollbackContest(result: BattleResult | null): void {
    if (!this.contest) return;
    if (this.pendingReturn !== undefined) result = this.pendingReturn;
    if (this.wayBack && !this.wayBack.back()) {
      this.pendingReturn = result;
      return;
    }
    this.pendingReturn = undefined;
    this.linked = false;
    this.script = null;
    if ((result === 'won' || result === 'lost') && this.gains?.list().some((g) => g.exp)) {
      this.contest.closing = true;
      this.contest.forced = undefined;
      this.script = this.recoverGains(result);
      this.advance(this.script);
      return;
    }
    this.settleContest(result);
  }

  /** El punto de retorno es anterior al combate. Hay que volver a dejar el reparto en el buzón. */
  private *recoverGains(result: BattleResult): Script {
    const save = this.deps.save();
    if (!save || !this.program) throw new GaveUp();
    this.box('setup', 0);
    this.box('party', save.party);
    this.box('scripted', 2);
    this.box('settled', 0);
    this.w32(this.program.missed, 0);
    this.writeGains();
    yield* this.call(this.program.settle, []);
    yield* this.readable();
    if (this.check()) this.leveled();
    this.settleContest(result);
  }

  private settleContest(result: BattleResult | null): void {
    const { wager, started } = this.contest!;
    if (started && wager && (result === 'won' || result === 'lost')) {
      const save = this.deps.save();
      if (!save) return this.rollbackContest('draw');
      const address = save.profile + this.deps.program.profile.money;
      const money = this.u32(address) + (result === 'won' ? wager : -wager);
      this.w32(address, Math.max(0, Math.min(MAX_MONEY, money)));
    }
    this.gains = null;
    this.contest = null;
    this.result = result;
    this.reset();
  }

  private *finishContest(result: number): Script {
    yield* this.release();
    if (this.contest!.patched && this.screens!.every((p) => this.matches(p.address, p.bytes))) {
      if (
        !this.deps.memory.writeCode(
          this.deps.region,
          this.screens!.map((p) => ({ address: p.address, bytes: p.original })),
        )
      )
        throw new GaveUp();
    }
    while (this.deps.watch.read()?.busy !== false) yield;
    const save = this.deps.save();
    if (!save || !this.before) throw new GaveUp();
    if (!this.gains && !this.matches(save.party, this.before.party)) this.write(save.party, this.before.party);
    yield* this.readable();
    if (this.check() && this.gains) this.leveled();
    this.settleContest(this.contest!.forced?.result ?? (result === 1 ? 'won' : result === LOST ? 'lost' : 'draw'));
  }

  constructor(private readonly deps: DuelDeps) {
    this.now = deps.now ?? (() => Date.now());
    this.wildData = hasWildDuo(deps.program) ? deps.program : null;
    // Lo que este programa aún no tiene se deja sin definir (son opcionales en `DuoBattle`), y el panel no lo enseña: los
    // salvajes en pareja y, sin la tabla de jefes, los ajustes de dificultad y nivel.
    if (!this.wildData) Object.assign(this, { wildReady: undefined });
    if (!deps.tables.sources) Object.assign(this, { fighterLevel: undefined, soloSettings: undefined });
    deps.battleCode?.().then(
      (code) => {
        this.screens = code && playerScreens(code);
        this.catchSites = code && findCatchSites(code);
      },
      () => void (this.catchSites = null),
    );
    deps.bagCode?.().then(
      (code) => void (this.roomSite = code && findRoomSite(code)),
      () => void (this.roomSite = null),
    );
  }

  available(): true | Unavailable {
    if (this.missing) return unavailable(this.deps.texts.noDuo);
    if (this.yields === 'none') return unavailable(this.deps.texts.noBattleData);
    if (!this.deps.save()) return unavailable(this.deps.texts.noSave);
    if (this.accompanied()) return unavailable(this.deps.texts.accompanied);
    if (this.able().length === 0) return unavailable(this.deps.texts.noneAble);
    return true;
  }

  /** Alguien camina contigo por la historia: el juego cambia todos los combates, y son los suyos. */
  private accompanied(): boolean {
    const { partnerFlag } = this.deps.program;
    return partnerFlag !== undefined && this.flag(partnerFlag);
  }

  /**
   * Fotogramas con el mapa libre que la cadena del Pokéradar sigue contando tras apagarse (`CHAIN_GRACE`), por si se ha
   * apagado porque sale un salvaje.
   */
  private chained = 0;

  /**
   * El Pokéradar en marcha: sus encuentros son del juego, a solas. Retenerlos o soltarlos se saltaría los pasos de la tarea
   * del salvaje que cuidan su cadena.
   */
  private chaining(): boolean {
    const { radar } = this.deps.program;
    const field = radar && this.deps.watch.read();
    const chain = field ? this.u32(field.at + radar.chain) : 0;
    return inRam(chain) && this.u32(chain + radar!.active) !== 0;
  }

  private slotsHere(): WildSlots | null {
    const field = this.deps.watch.read();
    return (field && this.deps.slots?.(field.at)) ?? null;
  }

  /** Hay un combate en marcha que no es en pareja: con un salvaje, con un entrenador a solas… */
  private inBattle(): boolean {
    const pointer = this.deps.watch.code()?.fieldPointer;
    const field = this.code && pointer ? this.u32(pointer) : 0;
    const task = field ? this.u32(field + this.deps.program.field.taskman) : 0;
    return task !== 0 && this.u32(task + TASK.func) === (this.code!.fn.battleTask | 1);
  }

  expect(partner: boolean, wild = false): void {
    this.partner = partner;
    const near = partner && wild;
    if (near && !this.nearWild) this.slotsHere(); // la primera vez pide a la ROM los Pokémon del día: que estén al salir el primero
    this.nearWild = near;
    if (partner) this.load();
  }

  soloSettings(settings: DuoSettings | null): void {
    this.solo = settings && { ...settings };
    if (this.soloActive()) this.load();
  }

  /** Si los ajustes a solas cambian algo: solo entonces se retienen los combates sin pareja. */
  private soloActive(): boolean {
    const s = this.solo;
    return s !== null && (s.difficulty !== 'Normal' || s.bosses !== null || s.trainers !== null);
  }

  /** Lo que hace falta de la ROM para retener: una vez. */
  private load(): void {
    if (this.yields) return;
    this.yields = 'reading';
    const none = () => void (this.yields = 'none');
    Promise.all([this.deps.yields(), this.deps.teams(), this.deps.previous()]).then(([yields, teams, previous]) => {
      this.previous = previous;
      this.yields = yields && teams && previous ? yields : 'none';
      this.teams = teams ?? [];
    }, none);
  }

  moves = (): readonly DuoMove[] => this.toLearn;

  learn(pid: number, move: number, instead: number | null): void {
    const i = this.toLearn.findIndex((m) => m.pid === pid && m.move === move);
    if (i < 0) return;
    this.toLearn.splice(i, 1);
    if (instead === null || instead < 0 || instead > 3) return;
    this.chores.push(() => this.teach(pid, move, instead));
    // Los que esperan de ese mismo Pokémon tienen que ver el cambio.
    for (const other of this.toLearn) if (other.pid === pid) other.knows = other.knows.with(instead, move);
  }

  /**
   * Si en este juego se puede capturar en unos salvajes en pareja: sin el código de combate o el de la mochila de su ROM, lo
   * que capturara se perdería. Sin eso, ni se une a los de la pareja ni retiene los suyos.
   */
  private canCatch = (): boolean => this.wildCode !== null && this.catchSites !== null && this.roomSite !== null;

  /** Si puede unirse ya a dos salvajes de la pareja: no hay espera, así que el mapa tiene que estar libre ahora. */
  wildReady(): boolean {
    if (
      !this.canCatch() ||
      this.program?.wild == null ||
      !this.started ||
      this.available() !== true ||
      this.phase() !== 'idle' ||
      this.deps.watch.read()?.busy !== false
    )
      return false;
    if (this.chaining() || this.deps.noWild?.()) return false;
    // Con un Repelente activo, a solas (decisión de #53). Sin saberlo aún, tampoco.
    return this.roamers !== null && this.read(this.roamers + this.wildData!.repel.offset, 1)?.[0] === 0;
  }

  phase = (): DuoPhase => (this.state === 'solo' ? 'fighting' : this.state === 'idle' && this.inBattle() ? 'busy' : this.state);
  alone = (): boolean => this.state === 'fighting' && this.gone;
  challenge = (): DuoChallenge | null => (this.state === 'challenged' ? this.current : null);

  outcome(): DuoOutcome | null {
    const out = this.ended;
    this.ended = null;
    return out;
  }

  fightAlone(): void {
    if (this.state !== 'challenged') return;
    if (this.soloActive() && !this.current?.wild && this.stillHeld()) {
      this.state = 'solo';
      this.script = this.asAlone(this.solo!);
      return;
    }
    this.box('phase', PHASE.alone);
    this.reset();
  }

  /** Anular los salvajes que esperan, sin combate: la pareja ha encontrado los suyos a la vez (ADR 0050). */
  drop(): void {
    if (this.state !== 'challenged' || !this.current?.wild) return;
    this.box('phase', PHASE.drop);
    this.reset();
  }

  fighterLevel(): number | undefined {
    if (!this.before || !this.fought.length) return undefined;
    const mons = this.partyMons();
    return Math.max(...this.fought.map((i) => mons[i]?.level ?? 0)) || undefined;
  }

  fightTogether(settings?: DuoSettings, partnerLevel?: number): void {
    if (this.state !== 'challenged' || !this.stillHeld()) return;
    this.state = 'fighting';
    this.clearPackets();
    this.script = this.asChallenged(settings && { ...settings }, partnerLevel);
  }

  /** Los miembros de la Liga que le quedan en este intento, o ninguno fuera de ella (ADR 0057). */
  ahead(): string[] {
    const { league } = this.deps.tables;
    return league ? aheadOf(league, this.deps.mapId?.() ?? null, (flag) => this.flag(flag)) : [];
  }

  /** Su combate retenido pasa a ser el lado 1 del de la pareja, que espera ante el mismo miembro de la Liga (ADR 0057). */
  fightBeside(lead: DuoChallenge): void {
    if (this.state !== 'challenged' || !this.stillHeld()) return;
    if (!this.current?.seat || lead.seat !== this.current.seat) return this.fightAlone();
    this.state = 'joining';
    this.beside = true;
    this.clearPackets();
    this.script = this.asBeside();
  }

  join(challenge: DuoChallenge): void {
    if (this.state !== 'idle' || this.available() !== true || this.inBattle()) return;
    // Lo manda el otro: un número fuera de la tabla haría que el juego leyera fuera de su archivo.
    if (!challenge.trainers.every((t) => t > 0 && t < this.teams.length)) return;
    const { wild, intro } = challenge;
    const fits = (i: DuoIntro) => [i.transition, i.music].every((n) => n >= 0 && n <= 0xffff);
    if (wild && !(this.wildCode && wild.species.every((s) => s > 0 && s <= MAX_SPECIES) && fits(wild))) return;
    if (intro && !fits(intro)) return;
    if (!wild && challenge.trainers.length === 0) return;
    this.state = 'joining';
    this.clearPackets();
    // Un fondo o un suelo que el juego no tiene le haría leer fuera de sus tablas: entonces, el de siempre.
    const { scene, ...rest } = challenge;
    this.current = scene !== undefined && knownScene(scene) ? challenge : rest;
    this.script = this.asPartner();
  }

  /** El juego sigue con el combate retenido: el reto aún vale. */
  private stillHeld(): boolean {
    return this.program !== null && this.box('phase') === PHASE.held;
  }

  /** Antes de que el otro sepa que se empieza: desde ese momento, lo que llegue es de este combate y no se puede perder. */
  private clearPackets(): void {
    this.inbox = [];
    this.flying = [];
    this.standIn = new StandIn();
    this.pausedAt = null;
    this.relief = null;
    this.moving.length = 0;
    this.battlers = false;
    this.touchScreen = false;
    this.catching = false;
    this.foes = [];
    this.sentCatches = 0;
    this.caughtForMe = [];
    this.sentThrows = 0;
    this.backs.clear();
    this.owedBalls = [];
  }

  cancel(): void {
    if (this.contest || this.state !== 'joining') return;
    if (this.beside) {
      this.script = null;
      return this.abandon();
    }
    if (this.program) this.box('phase', PHASE.idle); // la tarea que deja quieto el mapa acaba, si llegó a crearse
    this.reset();
  }

  partnerGone(): void {
    if (this.contest) return;
    if (this.state === 'joining') {
      if (this.beside) return this.cancel();
      this.reset();
    }
    if (this.state !== 'fighting') return;
    if (this.side === 0) this.gone = true;
    else if (this.wayBack?.back()) {
      // El combate lo decide el juego que se ha ido: este vuelve a su mapa, como si no se hubiera unido. Si luchaba desde
      // su propio combate, vuelve a tenerlo retenido, y lo pelea a solas.
      this.script = null;
      this.linked = false; // en ese momento aún no se había preparado nada
      if (this.beside) this.box('phase', PHASE.alone);
      this.finish('void');
    }
  }

  exchange(received: readonly DuoPacket[]): DuoPacket[] {
    if (this.pendingReturn === null) this.rollbackContest(null);
    if (this.contest) return [];
    // Lo que no cuadra no llega al juego: sin ello el combate no puede seguir, así que es como si el otro se hubiera ido.
    if (this.state === 'fighting') {
      // Dado por ido, lo suyo ya no cuenta.
      const kept = this.gone ? received.filter((p) => p.from === this.side) : received;
      if (kept.every(isSafe)) this.receive(kept);
      else this.partnerGone();
    }
    this.keepAlive();
    // Un estado cargado mientras se esperaba a la pareja: el combate retenido ya no está, y el reto no vale.
    if (this.state === 'challenged' && !this.stillHeld()) this.reset();
    if (this.state === 'solo' && !this.stillHeld()) {
      this.undo = null;
      this.reset();
    }
    if (!this.program || !this.started) return [];
    if (this.now() - this.checked.at >= CHECK_MS) this.checked = { at: this.now(), able: this.available() === true && this.phase() === 'idle' };
    if (this.chaining()) this.chained = CHAIN_GRACE;
    else if (this.chained > 0 && this.deps.watch.read()?.busy === false) this.chained--;
    const armed = !this.accompanied() && (this.partner || this.soloActive()) && this.state === 'idle' && this.checked.able && this.yields instanceof Map;
    this.box('armed', armed ? 1 : 0);
    if (this.program.wild) this.box('armedWild', armed && this.nearWild && this.canCatch() && this.chained === 0 ? 1 : 0);
    if (this.state === 'idle' && this.box('phase') === PHASE.held) this.hold();
    if (this.roamers === null && this.wildCode && !this.script && this.chores.length === 0 && this.partner) this.chores.push(() => this.findRoamers());
    if (!this.script && this.chores.length > 0 && this.state === 'idle' && this.deps.watch.read()?.busy === false) this.script = this.chores.shift()!();
    if (this.script) this.advance(this.script);
    if (this.state === 'fighting') {
      this.calmTouchScreen();
      this.allowCatching();
      this.collect();
      if (this.current?.wild) {
        this.watchCatches();
        this.countRoom();
      }
      if (this.gone) this.answerAlone();
      this.moveFoes();
      this.deliver();
    }
    this.flying.push(...this.outbox);
    return this.outbox.splice(0);
  }

  private receive(packets: readonly GamePacket[]): void {
    for (const p of packets) {
      // Lo de ss-link no es para el juego. Al compañero le llega lo que ha capturado.
      if (p.from === 0 && this.side === 1) {
        const item = p.data[0] | (p.data[1] << 8);
        if (p.type === PACKET.caught) this.caughtForMe.push(p.data);
        else if (p.type === PACKET.ball) this.owedBalls.push(item);
        else if (p.type === PACKET.ballBack && this.owedBalls.includes(item)) this.owedBalls.splice(this.owedBalls.indexOf(item), 1);
      }
      this.standIn.see(p);
      this.gains?.see(p);
      this.relieve(p);
      if (p.from === this.side) this.flying.shift(); // vuelven en el orden en que salieron
    }
    this.inbox.push(...packets);
    if (packets.length > 0) this.writeGains();
  }

  /** Un entrenador solo saca a los suyos en los dos lados (#317). Con dos, cada uno a los suyos. */
  private relieve(p: GamePacket): void {
    if (this.current?.trainers.length !== 1) return;
    const move = (this.relief ??= new Relief()).see(p);
    if (move) this.moving.push(move);
    this.moveFoes();
  }

  /** El equipo de ese sitio del campo, en el combate en marcha. */
  private teamAt(battler: number): number {
    const battle = this.u32(this.u32(this.code!.commandsPointer) + COMMANDS_OWNER);
    return this.u32(battle + this.deps.program.battleLayout.player + battler * 4);
  }

  /** Un Pokémon que el juego tenga a medio descifrar no se mueve: se vuelve a probar en el siguiente fotograma. */
  private moveFoes(): void {
    for (let m = this.moving[0]; m; m = this.moving[0]) {
      const [from, to] = [this.teamAt(m.from), this.teamAt(m.to)];
      const at = (party: number, slot: number) => party + PARTY.mons + slot * PARTY.mon;
      // Quien pasa, y el debilitado que se queda en su sitio.
      const comes = this.read(at(from, m.slot), PARTY.mon);
      const goes = this.read(at(to, m.how === 'swap' ? m.at : 0), PARTY.mon);
      if (!comes || !goes || !decodePartyPk4(comes) || !decodePartyPk4(goes)) return;
      this.write(at(to, m.at), comes);
      const adds = m.how === 'add';
      if (adds) this.w32(to + PARTY.count, m.at + 1);
      if (adds && m.slot === this.u32(from + PARTY.count) - 1) this.w32(from + PARTY.count, m.slot);
      else this.write(at(from, m.slot), goes);
      this.moving.shift();
    }
  }

  /** El otro se ha ido: lo de este juego ya no sale, y se contesta aquí mismo. */
  private answerAlone(): void {
    this.receive([...this.flying.splice(0), ...this.outbox.splice(0)]);
    this.receive(this.standIn.answers(() => this.partnerReplacement()));
  }

  /** El primero del compañero que siga en pie. */
  private partnerReplacement(): number {
    const battle = this.u32(this.u32(this.code!.commandsPointer) + COMMANDS_OWNER);
    const mons = this.monsAt(this.u32(battle + this.deps.program.battleLayout.player + 2 * 4));
    return Math.max(
      0,
      mons.findIndex((m) => m !== null && !m.egg && m.hp > 0),
    );
  }

  // ---- El código dentro del juego

  /** Lo pone si hace falta, con el mapa libre, y comprueba que sigue ahí: un estado de guardado puede no traerlo. */
  private keepAlive(player = false): void {
    if (this.missing) return;
    // Un estado de guardado de otra versión de la app trae su código, vivo y con la misma marca: ese hay que cambiarlo.
    if (this.program && this.started && isOurs(this.u32(this.program.base)) && this.u32(this.program.base + STAMP_AT) === this.program.stamp) {
      const beats = this.box('beats');
      if (beats !== this.heard.beats) this.heard = { beats, at: this.now() };
      if (this.now() - this.heard.at < SILENCE_MS || !this.deps.watch.read()) return;
    }
    // No está (aún, o porque se ha cargado un estado de antes): lo que hubiera en marcha, tampoco.
    this.started = false;
    this.linked = false;
    if (this.state !== 'idle') this.finish('void');
    const field = this.deps.watch.read();
    if (!field || field.busy || (!player && !this.partner && !this.soloActive() && this.state === 'idle') || this.deps.caller.running()) return;
    if (!this.code) {
      const view = this.deps.memory.read(this.deps.region, CODE_PART);
      const found = view && (this.alreadyThere(view) ?? findBattleCode(view));
      if (!found) return;
      if ('missing' in found) {
        this.missing = found.missing;
        return;
      }
      this.code = found;
      this.wildCode = this.wildData && (this.wildThere(view) ?? findWildCode(view, this.wildData.repel.part));
      this.pokedexGet = findPokedexGetter(view, found.fn.fillLinkSetup);
    }
    this.program = this.install(this.code);
    if (!this.program) return;
    this.started = this.deps.caller.start(field.playerTask, { func: this.code.fn.startTask, args: [this.program.tick, 0, TICK_PRIORITY] });
    this.heard = { beats: this.box('beats'), at: this.now() };
  }

  /** Dónde va nuestro bloque: al final de la memoria libre, justo delante de `GameCaller`. */
  private place(): number | null {
    const free = freeMemory(this.u32, this.deps.program);
    const base = ((free?.to ?? 0) - CALLER_SIZE - BLOCK_SIZE) & ~0xf;
    return free && base >= free.from ? base : null;
  }

  /** Lo que se encontró en otra sesión, si el juego ya trae nuestro código dentro de un estado guardado. */
  private alreadyThere(view: MemoryView): BattleCode | null {
    const base = this.place();
    if (base === null || !isOurs(this.u32(base))) return null;
    const words = Array.from({ length: FOUND.words }, (_, i) => this.u32(base + FOUND.at + i * 4));
    // Antes de la dificultad, las direcciones de los salvajes empezaban tres palabras antes.
    if (this.savedWild(view, base, FOUND.wild - 12)) words.fill(0, -3);
    return unpackCode(words, view, REPLACED_FUNCTIONS);
  }

  /** Lo mismo con las de los salvajes en pareja. */
  private wildThere(view: MemoryView): WildCode | null {
    const base = this.place();
    if (base === null || !isOurs(this.u32(base))) return null;
    return this.savedWild(view, base, FOUND.wild) ?? this.savedWild(view, base, FOUND.wild - 12);
  }

  private savedWild(view: MemoryView, base: number, offset: number): WildCode | null {
    return (
      this.wildData &&
      unpackWild(
        Array.from({ length: FOUND.wildWords }, (_, i) => this.u32(base + offset + i * 4)),
        view,
        this.wildData.repel.part,
      )
    );
  }

  private install(code: BattleCode): Program | null {
    const base = this.place();
    if (base === null) return null;
    const now = this.read(base, BLOCK_SIZE);
    if (!now) return null;
    if (!isOurs(this.u32(base)) && now.some((b) => b !== 0)) return null;
    const program = buildProgram(code, base, this.deps.program, this.wildCode);
    const there = program.pieces.every(({ address, bytes }) => this.read(address, bytes.length)?.every((b, i) => b === bytes[i]));
    // Lo de después del código, siempre a cero: puede venir de un estado guardado en mitad de un combate.
    const rest = program.box;
    this.write(rest, new Uint8Array(base + BLOCK_SIZE - rest));
    return there || this.deps.memory.writeCode(this.deps.region, program.pieces) ? program : null;
  }

  // ---- Los guiones

  private advance(script: Script): void {
    try {
      if (script.next().done && this.script === script) this.script = null;
    } catch (err) {
      if (!(err instanceof GaveUp)) throw err;
      if (this.contest) return this.rollbackContest('draw');
      this.abandon();
    }
  }

  /**
   * Algo no ha ido como debía antes de empezar el combate: el retado pelea a solas, con su combate como estaba, y el
   * compañero sigue en su mapa. Lo de la conexión, si se llegó a crear, se suelta.
   */
  private abandon(): void {
    this.box('active', 0);
    const own = this.side === 0 || this.beside; // el combate es suyo: sigue a solas
    if (own && this.undo) for (const { address, bytes } of this.undo) this.write(address, bytes);
    this.undo = null;
    this.box('phase', own ? PHASE.alone : PHASE.idle);
    this.finish('void');
    this.script = this.release();
  }

  /** Suelta lo que el juego preparó para la conexión. */
  private *release(): Script {
    if (!this.linked) return;
    this.linked = false;
    const { fn } = this.ready();
    try {
      yield* this.call(fn.freeCommands, []);
      yield* this.call(fn.syncFree, []);
      yield* this.call(fn.destroyHeap, [LINK_HEAP.id]);
    } catch (err) {
      if (!(err instanceof GaveUp)) throw err;
    }
  }

  /** Un entrenador ha retado al jugador, o han salido salvajes, y el combate espera. */
  private hold(): void {
    const setup = this.box('setup');
    if (this.u32(setup + this.deps.program.setup.type) === 0) return this.holdWild(setup);
    const ids = [1, 3].map((i) => this.u32(setup + this.deps.program.setup.trainerIds + i * 4)).filter((id, i, all) => id !== 0 && all.indexOf(id) === i);
    this.side = 0;
    const scene = this.read(setup + this.deps.program.setup.scene, 8);
    const { league, alone } = this.deps.tables;
    if (ids.some((id) => alone?.has(id))) return void this.box('phase', PHASE.alone);
    const seat = league && seatOf(league, ids);
    const place = seat ? { seat, ...(this.flag(league.cleared) ? { cleared: true } : {}) } : {};
    this.current = {
      trainers: ids,
      names: ids.map((_, i) => this.trainerName(setup, i === 0 ? 1 : 3)),
      ...(scene ? { scene: scene[0] | (scene[4] << 8) } : {}),
      ...place,
      intro: this.intro(),
    };
    this.state = 'challenged';
  }

  /** La entrada y la música que el juego ha elegido para el combate retenido, de su encuentro. */
  private intro(): DuoIntro {
    const env = this.u32(this.box('task') + TASK.env);
    return { transition: this.u32(env + INTRO_AT.transition), music: this.u32(env + INTRO_AT.music) };
  }

  /** Una marca del bloque de la partida (sin partida, ninguna). */
  private flag(flag: number): boolean {
    const save = this.deps.save();
    const byte = save && this.read(save.profile - this.deps.program.profile.at + flagsAt(this.deps.program) + (flag >> 3), 1);
    return (((byte?.[0] ?? 0) >> (flag & 7)) & 1) === 1;
  }

  /** Ha salido un salvaje con la pareja cerca: se elige el segundo y se ofrece. Si no hay segundo, sigue a solas. */
  private holdWild(setup: number): void {
    const [first] = this.monsAt(this.u32(setup + this.deps.program.setup.parties + 4));
    const slots = this.slotsHere();
    const second = first && slots && secondWild(slots, first, this.deps.random ?? Math.random);
    if (!second) {
      this.box('phase', PHASE.alone);
      return;
    }
    this.second = { ...second, form: second.species === UNOWN ? first.form : 0 };
    const scene = this.read(setup + this.deps.program.setup.scene, 8);
    this.side = 0;
    this.current = {
      trainers: [],
      names: [],
      ...(scene ? { scene: scene[0] | (scene[4] << 8) } : {}),
      wild: { species: [first.species, second.species], ...this.intro() },
    };
    this.state = 'challenged';
  }

  /**
   * A solas, con los ajustes (#119): el contrario crece y sube de nivel, como en pareja pero sin repartir ni conectar, y
   * sigue el combate del juego. Sin acompañantes. Si algo falla, su combate vuelve a como estaba.
   */
  private *asAlone(settings: DuoSettings): Script {
    const setup = this.box('setup');
    const done = () => {
      this.undo = null;
      this.box('phase', PHASE.alone);
      this.reset();
    };
    if (this.u32(setup + this.deps.program.setup.type) === COMPANION_TYPE) return done();
    const single = this.current!.trainers.length < 2;
    const sides = [1, 3].slice(0, single ? 1 : 2);
    const parties = sides.map((side) => this.u32(setup + this.deps.program.setup.parties + side * 4));
    const undo = parties.map((address) => ({ address, bytes: this.read(address, PARTY_SIZE) }));
    if (undo.some((u) => !u.bytes)) return done();
    this.undo = undo as MemoryPiece[];
    const level = Math.max(0, ...this.partyMons().map((mon) => (mon && !mon.egg ? mon.level : 0)));
    for (const [i, side] of sides.entries()) {
      const party = parties[i];
      const id = this.u32(setup + this.deps.program.setup.trainerIds + side * 4);
      const original = this.u32(party + PARTY.count);
      if (settings.difficulty !== 'Normal') yield* this.expand(party, id, settings.difficulty, single ? 6 : 3);
      const offset = this.deps.tables.sources?.has(id) ? settings.bosses : settings.trainers;
      if (offset === null || !level) continue;
      const custom = this.read(setup + this.deps.program.setup.trainers + side * TRAINER_SIZE, 1)![0] & 1;
      yield* this.raise(party, Math.max(1, Math.min(100, level + offset)), custom ? original : 0);
    }
    done();
  }

  private *asChallenged(settings?: DuoSettings, partnerLevel?: number): Script {
    const { fn } = this.ready();
    const setup = this.box('setup');
    const own = this.u32(setup + this.deps.program.setup.parties);
    const [foes, ally, others] = [1, 2, 3].map((i) => this.u32(setup + this.deps.program.setup.parties + i * 4));
    const companion = this.u32(setup + this.deps.program.setup.type) === COMPANION_TYPE;
    this.remember();
    this.prize = this.current!.wild ? 0 : this.prizeOf(setup);
    // Todo lo que se va a cambiar del combate, para dejarlo como estaba si algo falla antes de empezar. El equipo del
    // acompañante lo pisa la conexión con el del compañero.
    const undo = [setup, own, foes, others, ...(companion ? [ally] : [])].map((address, i) => ({
      address,
      bytes: this.read(address, i === 0 ? this.deps.program.setupSize : PARTY_SIZE),
    }));
    if (undo.some((u) => !u.bytes)) throw new GaveUp(); // aún no se ha tocado nada
    this.undo = undo as MemoryPiece[];
    this.fighters([...this.fought, ...this.rest]); // si alguno no se puede leer, mejor saberlo antes de tocar nada
    this.write(own, this.teamParty());
    if (this.current!.wild) {
      // Las Balls lanzadas y lo capturado son de este combate: se empieza de cero.
      this.write(this.program!.throws, new Uint8Array(4 + MAX_THROWS * 4));
      this.write(this.program!.catches, new Uint8Array(4 + MAX_CATCHES * CATCH.size));
      this.box('lastThrow', 0);
      const save = this.deps.save();
      this.ballsAtStart = save && this.read(save.profile - this.deps.program.profile.at + this.wildData!.bag.balls, this.wildData!.ballSlots * 4);
      yield* this.addWild(others);
    } else {
      const single = this.current!.trainers.length < 2;
      const sides = [foes, others];
      const original = this.u32(foes + PARTY.count);
      if (settings && settings.difficulty !== 'Normal') {
        for (const [i, party] of sides.entries()) {
          if (single && i === 1) break;
          const id = this.u32(setup + this.deps.program.setup.trainerIds + (1 + 2 * i) * 4);
          yield* this.expand(party, id, settings.difficulty, single ? 6 : 3);
        }
      }
      if (single) {
        if (this.u32(foes + PARTY.count) === 1) yield* this.addSpare(setup, foes, others);
        else this.split(setup, foes, others);
      }
      const local = settings && partnerLevel && this.fighterLevel();
      if (settings && local && partnerLevel) {
        const pair = Math.min(local, partnerLevel);
        for (const [i, party] of sides.entries()) {
          const side = 1 + 2 * i;
          const id = this.u32(setup + this.deps.program.setup.trainerIds + side * 4);
          const offset = this.deps.tables.sources?.has(id) ? settings.bosses : settings.trainers;
          if (offset === null) continue;
          const custom = this.read(setup + this.deps.program.setup.trainers + side * TRAINER_SIZE, 1)![0] & 1;
          const start = single && i === 1 ? this.u32(foes + PARTY.count) : 0;
          const count = single ? original : (this.teams[id]?.mons.length ?? 0);
          yield* this.raise(party, Math.min(100, pair + offset), custom ? count - start : 0);
        }
      }
    }
    if (companion) {
      // El compañero ocupa el sitio del acompañante: su hueco, el 2, queda como en un combate de dos entrenadores. Su
      // ficha la pisa `allySide`, y su equipo, la conexión.
      this.w32(setup + this.deps.program.setup.trainerIds + 2 * 4, 0);
      if (this.deps.program.setup.outOfBall !== undefined) this.write(setup + this.deps.program.setup.outOfBall + 2, Uint8Array.of(0xff));
    }
    yield* this.call(fn.allySide, [setup]);
    yield* this.connect();
    this.become(setup, 0);
    this.undo = null;
    this.box('phase', PHASE.fight);
    yield* this.untilBack();
  }

  /** El segundo salvaje, como lo crea el juego, en el lado de enfrente que queda libre. */
  private *addWild(others: number): Script {
    const { second, wildCode } = this;
    if (!second || !wildCode) throw new GaveUp();
    const at = others + PARTY.mons;
    yield* this.call(wildCode.fn.createMon, [at, second.species, second.level, RANDOM_IVS, Math.floor((this.deps.random ?? Math.random)() * NATURES)]);
    if (!decodePartyPk4(this.read(at, PARTY.mon) ?? new Uint8Array())) throw new GaveUp();
    this.w32(others + PARTY.capacity, PARTY.max);
    this.w32(others + PARTY.count, 1);
    // Como el primero: con el ID del jugador, que decide si es variocolor, y la letra de Unown del primero.
    const id = this.u32(this.deps.save()!.profile + this.deps.program.profile.id);
    for (const [what, value] of [[MON_DATA.otId, id], ...(second.form ? [[MON_DATA.form, second.form]] : [])]) {
      this.w32(this.program!.slots, value);
      yield* this.call(this.ready().fn.setMon, [at, what, this.program!.slots]);
    }
  }

  /**
   * El compañero, desde su propio combate retenido ante el mismo miembro de la Liga (ADR 0057): como el retado, pero en el
   * lado 1. Su tarea sigue desde el principio con el resultado para su guion, que pone la marca y abre la puerta, o lo lleva
   * al Centro Pokémon si pierden. Los equipos de verdad de los contrarios llegan del retado.
   */
  private *asBeside(): Script {
    const { fn } = this.ready();
    this.side = 1;
    const setup = this.box('setup');
    const own = this.u32(setup + this.deps.program.setup.parties);
    const [foes, others] = [1, 3].map((i) => this.u32(setup + this.deps.program.setup.parties + i * 4));
    // Si el retado se va a mitad, se vuelve aquí: con el combate retenido.
    this.wayBack = this.deps.memory.checkpoint();
    if (!this.wayBack) throw new GaveUp();
    this.remember();
    this.prize = this.prizeOf(setup);
    const undo = [setup, own, foes, others].map((address, i) => ({ address, bytes: this.read(address, i === 0 ? this.deps.program.setupSize : PARTY_SIZE) }));
    if (undo.some((u) => !u.bytes)) throw new GaveUp();
    this.undo = undo as MemoryPiece[];
    this.fighters([...this.fought, ...this.rest]);
    this.write(own, this.teamParty());
    if (this.u32(foes + PARTY.count) === 1) yield* this.addSpare(setup, foes, others);
    else this.split(setup, foes, others);
    yield* this.call(fn.allySide, [setup]);
    yield* this.connect();
    this.become(setup, 1);
    this.undo = null;
    this.box('phase', PHASE.fight);
    this.state = 'fighting';
    yield* this.untilBack();
  }

  private *asPartner(): Script {
    const { fn } = this.ready();
    this.side = 1;
    const giveUpAt = this.now() + JOIN_MS;
    // Una tarea que no hace nada deja el mapa quieto mientras se prepara. Solo entra si no hay otra: un menú, un diálogo…
    let task = 0;
    while (!task) {
      const field = this.deps.watch.read();
      if (field && !field.busy) {
        this.wayBack = this.deps.memory.checkpoint();
        if (!this.wayBack) throw new GaveUp();
        this.box('phase', PHASE.held);
        task =
          (yield* this.call(fn.createFieldTask, [field.at, this.program!.wait, 0], { address: field.at + this.deps.program.field.taskman, value: 0 })) ?? 0;
        if (!task) this.box('phase', PHASE.idle);
      }
      if (!task) {
        if (this.now() > giveUpAt) throw new GaveUp();
        yield;
      }
    }
    this.state = 'fighting';
    this.box('task', task);
    const field = this.deps.watch.read();
    if (!field) throw new GaveUp();
    this.remember();
    const type = this.contest ? TYPE.trainer | TYPE.link | (this.contest.double ? TYPE.doubles : 0) : DUO_TYPE;
    const setup = yield* this.need(fn.newSetup, [FIELD_HEAP, type]);
    this.write(this.program!.slots, this.contest ? new Uint8Array(PARTY.max) : Uint8Array.from({ length: PARTY.max }, (_, i) => (this.fought[i] ?? -1) + 1));
    yield* this.call(fn.fillLinkSetup, [setup, field.at, this.program!.slots]);
    // El juego no le pone el Pokérreloj a un combate por conexión, donde nadie evoluciona, y al evolucionar apunta en él:
    // sin esto escribiría a partir de un puntero nulo y se colgaría.
    const { poketch, profile } = this.deps.program;
    const save = this.deps.save();
    if (poketch && save) this.w32(setup + poketch.setup, save.profile - profile.at + poketch.save);
    const scene = this.current?.scene;
    if (scene !== undefined) {
      this.w32(setup + this.deps.program.setup.scene, scene & 0xff);
      this.w32(setup + this.deps.program.setup.scene + 4, scene >>> 8);
    }
    const wild = this.current?.wild;
    if (!wild && !this.contest) {
      const [first, second = first] = this.current!.trainers;
      this.w32(setup + this.deps.program.setup.trainerIds + 4, first);
      this.w32(setup + this.deps.program.setup.trainerIds + 12, second);
      // Los equipos de verdad llegan del retado: esto es para el premio, y la entrada y la música si una app anterior no las manda.
      yield* this.call(fn.loadTrainers, [setup, this.u32(field.at + this.deps.program.field.save), FIELD_HEAP]);
    }
    this.prize = wild || this.contest ? 0 : this.prizeOf(setup);
    yield* this.connect();
    // Llegan del otro juego: un salvaje no tiene entrenador del que sacarlas, y con entrenadores el juego miraría el tipo
    // por conexión (con `FRONTIER`) y daría las de la Frontera en vez de las suyas, como la de un líder. Una app anterior
    // no las manda: entonces, las del juego.
    const intro = wild ?? this.current?.intro;
    const transition = intro ? intro.transition : ((yield* this.call(fn.transition, [setup])) ?? 0);
    const music = intro ? intro.music : ((yield* this.call(fn.music, [setup])) ?? 0);
    const encounter = yield* this.need(fn.newEncounter, [setup, transition, music, 0]);
    this.become(setup, this.side);
    this.box('phase', PHASE.fight);
    this.w32(task + TASK.state, 0);
    this.w32(task + TASK.env, encounter);
    this.w32(task + TASK.func, this.program!.encounter);
    yield* this.untilBack();
  }

  /** Lo que el juego prepara al conectar dos consolas. */
  private *connect(): Generator<void, void> {
    const { fn } = this.ready();
    yield* this.need(fn.createHeap, [LINK_HEAP.parent, LINK_HEAP.id, LINK_HEAP.size]);
    this.linked = true;
    yield* this.call(fn.syncInit, [LINK_HEAP.id]);
    this.w32(this.program!.out, 0);
    this.w32(this.program!.in, 0);
    this.box('side', this.side);
    this.box('active', 1);
  }

  private become(setup: number, side: number): void {
    if (!this.contest) this.w32(setup + this.deps.program.setup.type, this.current?.wild ? WILD_DUO_TYPE : DUO_TYPE);
    const link = this.deps.program.setupLink;
    if (link) {
      for (let i = 0; i < 4; i++) this.w32(setup + link.positions + i * 4, i);
      this.write(setup + link.side, Uint8Array.of(side, 0));
      this.write(setup + link.mode, Uint8Array.of(this.contest ? (this.contest.double ? 7 : 0) : FOUR_PLAYERS));
    }
    const save = this.deps.save();
    if (!save) throw new GaveUp();
    this.box('party', save.party);
    this.box('profile', save.profile);
    this.box('setup', setup);
    this.box('settled', this.contest && !this.contest.rival ? 2 : 0);
    this.box('levelUps', 0);
    this.box('scripted', this.contest ? 2 : this.beside ? 1 : 0);
    if (this.contest) {
      if (!this.contest.rival) return;
      // En un reto se conserva el orden completo, incluidos huevos y debilitados.
      this.fought = this.partyMons().map((_, i) => i);
      this.rest = [];
    }
    if (this.current?.wild) this.storage = this.u32(setup + this.wildData!.setupStorage);
    this.w32(this.program!.missed, 0);
    this.gains = new Gains(
      side,
      this.fighters(this.fought),
      (battler, slot) => (this.contest ? (this.contest.rival?.[slot] ?? null) : this.foeAt(battler, slot)),
      (species) => (this.yields instanceof Map ? (this.yields.get(species) ?? null) : null),
      this.fighters(this.rest),
      this.deps.percent,
      !!this.contest,
    );
    this.writeGains();
  }

  /** Los de esos huecos, como están al empezar. */
  private fighters(slots: readonly number[]): Fighter[] {
    const { party, profile } = this.before!;
    const own = new DataView(profile.buffer, profile.byteOffset);
    return slots.map((slot) => {
      const raw = party.slice(PARTY.mons + slot * PARTY.mon, PARTY.mons + (slot + 1) * PARTY.mon);
      const [mon, origin] = [decodePartyPk4(raw), monOrigin(raw)];
      if (!mon || !origin) throw new GaveUp();
      const traded =
        origin.trainerId === own.getUint32(this.deps.program.profile.id, true)
          ? 'no'
          : origin.language === profile[this.deps.program.profile.language]
            ? 'same-language'
            : 'other-language';
      return {
        unavailable: mon.egg || !mon.hp,
        item: mon.item,
        evs: mon.evs,
        level: mon.level,
        expRoom: () => this.deps.expRoom?.(mon.species, mon.level, origin.exp),
        traded,
      };
    });
  }

  /** El rival de ese sitio del campo, del equipo que tiene el combate en marcha. */
  private foeAt(battler: number, slot: number): PartyMon | null {
    return this.monsAt(this.teamAt(battler))[slot] ?? null;
  }

  /** Deja al código del juego lo que le toca a cada uno. Lo reparte él, en cuanto acaba el combate. */
  private writeGains(): void {
    if (!this.gains || !this.program || this.box('settled')) return;
    const all = this.gains.list();
    const [mine, rest] = [all.slice(0, this.fought.length), all.slice(this.fought.length)];
    this.joined = this.rest.filter((_, i) => rest[i].exp > 0);
    const paid = [...mine, ...rest.filter((r) => r.exp > 0)];
    this.written = paid.map((p) => p.exp);
    this.write(
      this.program.joins,
      Uint8Array.from({ length: PARTY.max + 1 }, (_, i) => (this.joined[i] ?? -1) + 1),
    );
    paid.forEach(({ exp, evs }, i) => {
      const at = this.program!.gains + i * GAIN.size;
      this.w32(at + GAIN.exp, exp);
      this.write(at + GAIN.evs, Uint8Array.from(evs));
    });
    for (let i = paid.length; i < PARTY.max; i++) this.w32(this.program.gains + i * GAIN.size, 0);
  }

  private prizeOf(setup: number): number {
    let prize = 0;
    for (const i of this.current!.trainers.length > 1 ? [1, 3] : [1]) {
      const trainer = setup + this.deps.program.setup.trainers + i * TRAINER_SIZE;
      const last = this.monsAt(this.u32(setup + this.deps.program.setup.parties + i * 4)).at(-1);
      if (last) prize += prizeFor(this.deps.tables.prizes, this.read(trainer + TRAINER.class, 1)![0], last.level, this.u32(trainer + TRAINER.pair) !== 0);
    }
    return prize;
  }

  /** Espera a que el combate acabe y el jugador esté de vuelta, recoge lo de la conexión y comprueba la partida. */
  private *untilBack(): Generator<void, void> {
    while (this.box('phase') !== PHASE.done) {
      if (this.box('phase') === PHASE.idle) {
        this.linked = false; // se ha cargado un estado de antes del combate: no hay nada preparado
        if (this.contest) {
          this.wayBack = null;
          return this.rollbackContest('draw');
        }
        return this.finish('void');
      }
      yield;
    }
    if (this.contest) this.contest.closing = true;
    const result = this.box('result');
    // Lo que quede por mandar al otro sale ya: lo que hace falta para que su juego también acabe.
    while (this.u32(this.program!.out) > 0) yield;
    this.box('active', 0);
    this.box('phase', PHASE.idle);
    if (this.contest) return yield* this.finishContest(result);
    // Con salvajes, la regla del juego: capturar y huir son ganar. Contra entrenadores, solo ganar cobra.
    const won = this.current?.wild ? result !== LOST && result !== DRAW : result === 1;
    let caught: string[] | undefined;
    if (this.current?.wild) {
      const mine =
        this.side === 0
          ? this.listedCatches()
              .filter((c) => c.thrower === 0)
              .map((c) => c.mon)
          : this.caughtForMe.splice(0);
      const [seen, partner] = [this.foes, this.side === 1];
      // El retado recupera las Balls que no eran suyas o no se lanzaron; el compañero, su mochila del combate, menos las suyas.
      const refunds = partner || !this.ballsAtStart ? [] : refundsFor(this.ballsAtStart, this.listedThrows());
      const bag = partner ? this.read(this.u32(this.box('setup') + this.wildData!.setupBag), this.wildData!.bag.size) : null;
      const owed = this.owedBalls.splice(0);
      this.chores.push(() => this.keepCaught(mine, seen, partner));
      this.chores.push(() => this.settleBag(bag, refunds, owed));
      caught = mine.flatMap((raw) => decodePartyPk4(raw)?.nickname ?? []);
    }
    this.wayBack = null; // el combate ya cuenta: aunque el otro se vaya, no se deshace
    yield* this.readable();
    const intact = this.check();
    const levels = intact ? this.leveled() : [];
    const exp = intact ? this.earned() : [];
    if (won && intact) this.pay();
    this.finish(won ? 'won' : 'lost', won && intact ? this.prize : 0, levels, caught, exp);
    yield* this.release();
  }

  /** Lo que ha apuntado el código del retado: quién lanzó la Ball y el Pokémon. */
  private listedCatches(): { thrower: number; mon: Uint8Array }[] {
    const at = this.program!.catches;
    const count = Math.min(this.u32(at), MAX_CATCHES);
    return Array.from({ length: count }, (_, i) => {
      const entry = at + 4 + i * CATCH.size;
      return { thrower: this.read(entry + CATCH.thrower, 1)?.[0] ?? 0xff, mon: this.read(entry + CATCH.mon, PARTY.mon) ?? new Uint8Array() };
    }).filter((c) => decodePartyPk4(c.mon) !== null);
  }

  /** Con la mochila abierta en un salvaje en pareja (en el juego de cada uno), el sitio para capturar es el de la partida. */
  private countRoom(): void {
    const site = this.roomSite;
    const there = site && this.read(site.at, site.game.length);
    if (site && there?.every((b, i) => b === site.game[i])) this.deps.memory.writeCode(this.deps.region, [roomPatch(site.at, this.program!.catchCount)]);
  }

  /** Los errantes de la partida: no cambian de sitio mientras dura. */
  private *findRoamers(): Script {
    const field = this.deps.watch.read();
    if (!field || !this.wildCode) return;
    const at = yield* this.call(this.wildCode.fn.roamers, [this.u32(field.at + this.deps.program.field.save)]);
    if (at && inRam(at)) this.roamers = at;
  }

  /** Las Balls que ha apuntado el código del retado. */
  private listedThrows(): { item: number; thrower: number; back: boolean }[] {
    const at = this.program!.throws;
    return Array.from({ length: Math.min(this.u32(at), MAX_THROWS) }, (_, i) => {
      const w = this.u32(at + 4 + i * 4);
      return { item: w & 0xffff, thrower: (w >>> CATCH.sideShift) & 0xff, back: w >>> CATCH.returnedShift !== 0 };
    });
  }

  /** La mochila de la partida al acabar, con el mapa libre (las cuentas, en `bag.ts`). */
  private *settleBag(bag: Uint8Array | null, refunds: readonly number[], owed: readonly number[]): Script {
    const save = this.deps.save();
    if (!save || !this.wildData) return;
    const { bag: at, ballSlots } = this.wildData;
    const block = save.profile - this.deps.program.profile.at;
    if (bag) this.write(block + at.at, bag);
    let pocket = this.read(block + at.balls, ballSlots * 4);
    if (!pocket) return;
    for (const item of refunds) pocket = addBalls(pocket, item, 1);
    for (const item of owed) pocket = addBalls(pocket, item, -1);
    this.write(block + at.balls, pocket);
    yield;
  }

  /** Mientras dura el combate: los dos salvajes al empezar, y al compañero, lo que capture, en cuanto lo captura. */
  private watchCatches(): void {
    const commands = this.u32(this.code!.commandsPointer);
    if (this.foes.length === 0 && this.hasBattlers(commands)) {
      const battle = this.u32(commands + COMMANDS_OWNER);
      this.foes = [1, 3]
        .map((b) => this.read(this.u32(battle + this.deps.program.battleLayout.player + b * 4) + PARTY.mons, PARTY.mon))
        .filter((m): m is Uint8Array => m !== null && decodePartyPk4(m) !== null);
    }
    if (this.side !== 0 || !this.catching) return;
    // Las Balls del compañero: en cuanto se lanzan, y si se le devuelven.
    const throws = this.listedThrows();
    throws.forEach(({ item, thrower, back }, i) => {
      if (thrower !== 2) return;
      const data = Uint8Array.of(item & 0xff, item >>> 8);
      if (i >= this.sentThrows) this.outbox.push({ from: 0, type: PACKET.ball, data });
      if (back && !this.backs.has(i)) {
        this.backs.add(i);
        this.outbox.push({ from: 0, type: PACKET.ballBack, data });
      }
    });
    this.sentThrows = throws.length;
    const listed = Math.min(this.u32(this.program!.catches), MAX_CATCHES);
    for (; this.sentCatches < listed; this.sentCatches++) {
      const entry = this.program!.catches + 4 + this.sentCatches * CATCH.size;
      const mon = this.read(entry + CATCH.mon, PARTY.mon);
      if (this.read(entry + CATCH.thrower, 1)?.[0] === 2 && mon) this.outbox.push({ from: 0, type: PACKET.caught, data: mon });
    }
  }

  /**
   * Con el mapa libre, lo capturado entra en la partida: en el equipo si cabe y si no en la primera caja con sitio, y se apunta
   * en la Pokédex con los dos salvajes como vistos. Lo del compañero lleva antes sus propios datos de entrenador: el juego del
   * retado le puso los suyos.
   */
  private *keepCaught(mine: readonly Uint8Array[], seen: readonly Uint8Array[], partner: boolean): Script {
    const sites = this.catchSites;
    const save = this.deps.save();
    const field = this.deps.watch.read();
    if (!sites || !save || !field || !this.program) return;
    const scratch = this.program.catches;
    const dex = this.pokedexGet === null ? undefined : yield* this.call(this.pokedexGet, [this.u32(field.at + this.deps.program.field.save)]);
    const mark = function* (this: Duel, flag: number) {
      if (dex) yield* this.call(flag, [dex, scratch]);
    }.bind(this);
    for (const raw of seen) {
      this.write(scratch, raw);
      yield* mark(sites.seenFlag);
    }
    for (const raw of mine) {
      this.write(scratch, raw);
      if (partner) {
        const { getMon } = this.ready().fn;
        const where = (yield* this.call(getMon, [scratch, this.deps.program.monData.metLocation, 0])) ?? 0;
        const kind = (yield* this.call(getMon, [scratch, this.deps.program.monData.ball, 0])) ?? 0;
        const ground = (yield* this.call(getMon, [scratch, this.deps.program.monData.metTerrain, 0])) ?? 0;
        yield* this.call(sites.memo, [scratch, save.profile, kind, where, ground, FIELD_HEAP]);
      }
      yield* mark(sites.seenFlag);
      yield* mark(sites.caughtFlag);
      if (this.u32(save.party + PARTY.count) < PARTY.max) yield* this.call(sites.partyAdd, [save.party, scratch]);
      else if (this.storage) {
        const box = yield* this.call(sites.findBox, [this.storage]);
        if (box !== undefined && box < BOXES) yield* this.call(sites.placeInBox, [this.storage, box, scratch]);
      }
    }
  }

  /** Espera a leer a todo el equipo: de uno a medio descifrar no se sabría ni que ha subido ni qué movimiento le falta. */
  private *readable(): Script {
    const limit = this.now() + READ_MS;
    while (this.partyMons().includes(null) && this.now() < limit) yield;
  }

  /** Los que han subido de nivel, y los movimientos para los que no tenían hueco. */
  private leveled(): DuoOutcome['levels'] {
    const now = this.partyMons();
    const slots = [...this.fought, ...this.joined];
    const missed = Math.min(this.u32(this.program!.missed), MAX_MISSED);
    for (let i = 0; i < missed; i++) {
      const word = this.u32(this.program!.missed + 4 + i * 4);
      const mon = now[slots[word >>> 16]];
      const known = mon && this.movesOf(slots[word >>> 16]);
      if (mon && known) this.toLearn.push({ pid: mon.pid, name: mon.nickname, move: word & 0xffff, knows: known });
    }
    const ups = this.box('levelUps');
    return slots.flatMap((slot, i) => (ups & (1 << i) && now[slot] ? [{ name: now[slot].nickname, level: now[slot].level }] : []));
  }

  /** Lo que ha ganado cada uno de esta partida, con su nombre de ahora: lo que se dejó al juego para repartir. */
  private earned(): NonNullable<DuoOutcome['exp']> {
    const now = this.partyMons();
    const ups = this.box('levelUps');
    return [...this.fought, ...this.joined].flatMap((slot, i) => {
      const [mon, exp] = [now[slot], this.written[i] ?? 0];
      return mon && exp > 0 ? [{ name: mon.nickname, exp, ...(ups & (1 << i) ? { level: mon.level } : {}) }] : [];
    });
  }

  private movesOf(slot: number): number[] | null {
    const save = this.deps.save();
    const raw = save && this.read(save.party + PARTY.mons + slot * PARTY.mon, PARTY.mon);
    return (raw && monOrigin(raw)?.moves) ?? null;
  }

  private pay(): void {
    const save = this.deps.save();
    if (!save) return;
    if (this.gains?.doublesPrize()) this.prize *= 2;
    this.w32(save.profile + this.deps.program.profile.money, Math.min(MAX_MONEY, this.u32(save.profile + this.deps.program.profile.money) + this.prize));
  }

  private *teach(pid: number, move: number, instead: number): Script {
    const save = this.deps.save();
    if (!save) return;
    // Por el PID, que no va cifrado: el juego puede tenerlo a medio descifrar, y no aprendería el movimiento.
    const at = Array.from({ length: Math.min(this.u32(save.party + PARTY.count), PARTY.max) }, (_, i) => save.party + PARTY.mons + i * PARTY.mon).find(
      (a) => this.u32(a) === pid,
    );
    if (at === undefined) return;
    // Los PP extra del que olvida no son del nuevo. En Diamante, `setMove` no los quita, y los contaría en los PP.
    this.w32(this.program!.slots, 0);
    yield* this.call(this.ready().fn.setMon, [at, MON.firstPpUp + instead, this.program!.slots]);
    yield* this.call(this.ready().fn.setMove, [at, move, instead]);
  }

  private finish(result: DuoOutcome['result'], prize = 0, levels: DuoOutcome['levels'] = [], caught?: string[], exp: DuoOutcome['exp'] = []): void {
    const { trainers, names } = this.current ?? { trainers: [], names: [] };
    // Un combate a solas no tiene nada que contar: lo lleva el juego.
    if (this.state !== 'solo') this.ended = { result, trainers, names, prize, levels, ...(caught?.length ? { caught } : {}), ...(exp.length ? { exp } : {}) };
    this.gains = null;
    this.written = [];
    this.reset();
  }

  /** Deja de estar en nada. El guion sigue si aún tiene que recoger. */
  private reset(): void {
    if (this.state === 'joining' || this.state === 'challenged') this.script = null;
    // A solas no hay nada que recoger: si el combate ya no está, su guion no puede volver a tocar esa memoria.
    if (this.state === 'solo') {
      this.script = null;
      this.undo = null;
    }
    this.state = 'idle';
    this.current = null;
    this.gone = false;
    this.wayBack = null;
    this.beside = false;
    this.inbox = [];
  }

  // ---- La partida

  private remember(): void {
    const save = this.deps.save();
    const [party, profile] = [save && this.read(save.party, PARTY_SIZE), save && this.read(save.profile, this.deps.program.profile.size)];
    if (!party || !profile) throw new GaveUp();
    this.before = { party, profile };
    const able = this.able();
    this.fought = able.slice(0, TEAM);
    this.rest = able.slice(TEAM);
    this.joined = [];
  }

  /** La red de seguridad: si la ficha o quiénes son los Pokémon no son los de antes, vuelve todo a como estaba. */
  private check(): boolean {
    const save = this.deps.save();
    const { before } = this;
    this.before = null;
    if (!save || !before) return false;
    const who = (party: Uint8Array) => {
      const dv = new DataView(party.buffer, party.byteOffset);
      return Array.from({ length: PARTY.max }, (_, i) => dv.getUint32(PARTY.mons + i * PARTY.mon, true)).join() + dv.getUint32(PARTY.count, true);
    };
    const [party, profile] = [this.read(save.party, before.party.length), this.read(save.profile, before.profile.length)];
    const nameAndId = (p: Uint8Array) => p.subarray(0, 20).join();
    if (party && profile && who(party) === who(before.party) && nameAndId(profile) === nameAndId(before.profile)) return true;
    this.write(save.party, before.party);
    this.write(save.profile, before.profile);
    return false;
  }

  private partyMons(): (PartyMon | null)[] {
    const save = this.deps.save();
    return save ? this.monsAt(save.party) : [];
  }

  private monsAt(address: number): (PartyMon | null)[] {
    const raw = this.read(address, PARTY_SIZE);
    if (!raw) return [];
    const count = new DataView(raw.buffer, raw.byteOffset).getUint32(PARTY.count, true);
    return Array.from({ length: Math.min(count, PARTY.max) }, (_, i) =>
      decodePartyPk4(raw.slice(PARTY.mons + i * PARTY.mon, PARTY.mons + (i + 1) * PARTY.mon)),
    );
  }

  /** Los huecos de los que pueden luchar. Lo hacen los tres primeros. */
  private able = (): number[] => this.partyMons().flatMap((mon, i) => (mon && !mon.egg && mon.hp > 0 ? [i] : []));

  /** Un equipo solo con ellos. */
  private teamParty(): Uint8Array {
    const { party } = this.before!;
    const out = new Uint8Array(party.length);
    const slots = this.fought;
    new DataView(out.buffer).setUint32(PARTY.capacity, PARTY.max, true);
    new DataView(out.buffer).setUint32(PARTY.count, slots.length, true);
    slots.forEach((slot, i) => out.set(party.subarray(PARTY.mons + slot * PARTY.mon, PARTY.mons + (slot + 1) * PARTY.mon), PARTY.mons + i * PARTY.mon));
    return out;
  }

  /** Los huecos pertenecen al equipo temporal del contrario. Solo se publican tras crearlos. */
  private *expand(party: number, id: number, difficulty: DuoSettings['difficulty'], capacity: 3 | 6): Script {
    const { sources } = this.deps.tables;
    if (!this.previous || !sources?.has(id)) return;
    let count = this.u32(party + PARTY.count);
    if (count !== this.teams[id]?.mons.length) return;
    for (const { species, level } of extras(
      sources,
      this.teams,
      this.previous,
      id,
      difficulty,
      capacity,
      (species) => species >= 1 && species <= MAX_SPECIES,
    )) {
      if (count >= capacity || level < 1 || level > 100) throw new GaveUp();
      const at = party + PARTY.mons + count * PARTY.mon;
      // IV de 15 en las seis estadísticas y personalidad estable para cada hueco.
      yield* this.call(this.ready().fn.createTrainerMon, [at, species, level, 0x1ef7bdef, 0x40000000 + id * 8 + count]);
      const bytes = this.read(at, PARTY.mon);
      const mon = bytes && decodePartyPk4(bytes);
      if (mon?.species !== species || mon.level !== level) throw new GaveUp();
      this.w32(party + PARTY.count, ++count);
    }
  }

  /** Tras repartir, solo los originales con movimientos propios los conservan. */
  private *raise(party: number, level: number, custom: number): Script {
    const { fn } = this.ready();
    for (const [i, mon] of this.monsAt(party).entries()) {
      if (!mon) throw new GaveUp();
      if (mon.level >= level) continue;
      const at = party + PARTY.mons + i * PARTY.mon;
      const exp = yield* this.need(fn.levelExp, [mon.species, level]);
      this.w32(this.program!.slots, exp);
      yield* this.call(fn.setMon, [at, MON.exp, this.program!.slots]);
      yield* this.call(fn.calcStats, [at]);
      if (i < custom) continue;
      for (let slot = 0; slot < 4; slot++) yield* this.call(fn.setMove, [at, 0, slot]);
      yield* this.call(fn.initMoves, [at]);
    }
  }

  /** A un entrenador con un solo Pokémon se le presta otro parecido, del equipo de un colega. */
  private *addSpare(setup: number, foes: number, others: number): Script {
    const id = this.u32(setup + this.deps.program.setup.trainerIds + 4);
    const spare = spareFor(this.teams, id);
    const field = this.deps.watch.read();
    if (!spare || !field) throw new GaveUp();
    this.w32(setup + this.deps.program.setup.trainerIds + 12, spare.trainer);
    yield* this.call(this.ready().fn.loadTrainers, [setup, this.u32(field.at + this.deps.program.field.save), FIELD_HEAP]);
    const mon = this.read(others + PARTY.mons + spare.slot * PARTY.mon, PARTY.mon);
    if (!mon || !decodePartyPk4(mon)) throw new GaveUp();
    this.write(others + PARTY.mons, mon);
    this.w32(others + PARTY.count, 1);
    this.sameTrainer(setup);
  }

  /** El de los dos lados es el mismo. */
  private sameTrainer(setup: number): void {
    this.w32(setup + this.deps.program.setup.trainerIds + 12, this.u32(setup + this.deps.program.setup.trainerIds + 4));
    this.write(setup + this.deps.program.setup.trainers + 3 * TRAINER_SIZE, this.read(setup + this.deps.program.setup.trainers + TRAINER_SIZE, TRAINER_SIZE)!);
  }

  /** Un entrenador solo reparte su equipo entre los dos lados. Si uno se queda sin nadie, `Relief` le pasa a los del otro. */
  private split(setup: number, foes: number, others: number): void {
    const count = this.u32(foes + PARTY.count);
    if (count < 2 || count > PARTY.max) throw new GaveUp();
    const here = Math.ceil(count / 2);
    const there = count - here;
    const from = foes + PARTY.mons + here * PARTY.mon;
    this.write(others + PARTY.mons, this.read(from, there * PARTY.mon)!);
    this.w32(others + PARTY.capacity, PARTY.max);
    this.w32(others + PARTY.count, there);
    this.w32(foes + PARTY.count, here);
    this.sameTrainer(setup);
  }

  private trainerName(setup: number, which: number): string {
    const raw = this.read(setup + this.deps.program.setup.trainers + which * TRAINER_SIZE + TRAINER.name, TRAINER.nameChars * 2)!;
    return decodeText4(new Uint16Array(raw.slice().buffer));
  }

  // ---- Los paquetes

  private collect(): void {
    const { out } = this.program!;
    const used = this.u32(out);
    if (!used) return;
    const packets = readOut(this.read(out + 4, used) ?? new Uint8Array(), this.side);
    this.w32(out, 0);
    this.outbox.push(...(packets ?? []));
  }

  private deliver(): void {
    const program = this.program!;
    if (!this.box('active') || this.inbox.length === 0 || this.u32(program.in) !== 0) return;
    const beats = this.box('beats');
    if (this.pausedAt !== null && (beats - this.pausedAt) >>> 0 < PAUSE_BEATS) return;
    this.pausedAt = null;
    const commands = this.u32(this.code!.commandsPointer);
    const closing = this.inbox.some((p) => p.type === PACKET.close);
    const { bytes, pause } = takeIn(this.inbox, { commands: commands !== 0, battlers: this.hasBattlers(commands) });
    if (bytes.length === 0) return;
    if (closing && !this.inbox.some((p) => p.type === PACKET.close)) this.tellResult(commands);
    this.write(program.in + 4, bytes);
    this.w32(program.in, bytes.length);
    if (pause) this.pausedAt = beats;
  }

  /**
   * El retado cierra el combate. Si se pierde, el juego ya se lo ha dicho al compañero; si se gana, no lo dice contra salvajes
   * ni, en Diamante, contra entrenadores: a su guion de victoria le falta la orden. Sin resultado, el del compañero no
   * repartiría la experiencia ni miraría si alguien evoluciona: ha ganado.
   */
  private tellResult(commands: number): void {
    if (this.side !== 1 || !this.current || this.contest) return;
    const battle = this.u32(commands + COMMANDS_OWNER);
    const { battleResult } = this.deps.program;
    if (inRam(battle) && this.read(battle + battleResult, 1)?.[0] === 0) this.write(battle + battleResult, Uint8Array.of(WON));
  }

  /**
   * En cuanto el combate se carga, y antes de que dibuje la pantalla táctil, que no se crea en la Frontera Batalla. Es
   * código recién cargado, pero un combate anterior en el mismo sitio pudo dejarlo traducido: `writeCode`.
   */
  private calmTouchScreen(): void {
    if (this.touchScreen || !this.u32(this.code!.commandsPointer)) return;
    this.touchScreen = true;
    const view = this.deps.memory.read(this.deps.region);
    if (!view) return;
    const finder = new CodeFinder(view);
    for (const option of FRONTIER_CHECKS) {
      const changes = patches(finder, option);
      if (changes) return void this.deps.memory.writeCode(this.deps.region, changes);
    }
  }

  /**
   * En los salvajes en pareja, el juego del retado (el que decide) deja abrir la mochila y capturar, en cuanto el combate se
   * carga y antes de que nadie pueda elegir. Solo en este combate: el código de combate se carga con cada uno.
   */
  private allowCatching(): void {
    const sites = this.catchSites;
    if (this.catching || this.side !== 0 || !this.current?.wild || !sites || !this.u32(this.code!.commandsPointer)) return;
    const there = this.read(sites.bagBlock, 2);
    if (!there || (there[0] | (there[1] << 8)) !== sites.bagShut) return; // aún no está cargado
    this.catching = true;
    const program = this.program!;
    const words = [sites.targetMenu, sites.randomTarget, sites.freeTail, sites.exit, sites.deleteBall, sites.memoInBattle];
    [OV.targetMenu, OV.randomTarget, OV.freeTail, OV.exit, OV.deleteBall, OV.memoInBattle].forEach((i, k) => this.w32(program.ov + i * 4, words[k] | 1));
    this.w32(program.ov + OV.act * 4, sites.act);
    this.w32(program.ov + OV.pickTarget * 4, sites.pickTarget);
    this.write(program.throws, new Uint8Array(4 + MAX_THROWS * 4));
    this.write(program.catches, new Uint8Array(4 + MAX_CATCHES * CATCH.size));
    this.deps.memory.writeCode(
      this.deps.region,
      catchPatches(sites, { target: program.catchTarget, aim: program.catchAim, start: program.catchStart, caught: program.catchCaught }),
    );
  }

  private hasBattlers(commands: number): boolean {
    if (this.battlers || !commands) return this.battlers;
    const battle = this.u32(commands + COMMANDS_OWNER);
    this.battlers = inRam(battle) && inRam(this.u32(battle + BATTLERS)) && inRam(this.u32(battle + BATTLERS + 4));
    return this.battlers;
  }

  // ---- Hablar con el juego

  private ready(): BattleCode {
    if (!this.code || !this.program) throw new GaveUp();
    return this.code;
  }

  /** Pide al juego que llame a una función, y espera. Undefined si la condición ya no se cumplía. */
  private *call(func: number, args: number[], onlyIf?: { address: number; value: number }): Generator<void, number | undefined> {
    if (args.length > MAX_ARGS) throw new Error(`Una función del juego recibe ${MAX_ARGS} datos como mucho`);
    const limit = this.now() + CALL_MS;
    while (this.box('call') === CALL.asked || this.box('call') === CALL.running) {
      if (this.now() > limit) throw new GaveUp();
      yield;
    }
    this.box('func', func | 1);
    for (let i = 0; i < MAX_ARGS; i++) this.w32(this.program!.box + (BOX.args + i) * 4, args[i] ?? 0);
    this.box('ifAddress', onlyIf?.address ?? 0);
    this.box('ifValue', onlyIf?.value ?? 0);
    this.box('call', CALL.asked);
    while (this.box('call') === CALL.asked || this.box('call') === CALL.running) {
      if (this.now() > limit) throw new GaveUp();
      yield;
    }
    if (this.box('call') === CALL.refused) {
      this.box('call', CALL.done);
      return undefined;
    }
    return this.box('returned');
  }

  /** Una llamada que tiene que devolver algo. */
  private *need(func: number, args: number[]): Generator<void, number> {
    const result = yield* this.call(func, args);
    if (!result) throw new GaveUp();
    return result;
  }

  private box(field: Exclude<keyof typeof BOX, 'size' | 'args'>, value?: number): number {
    const at = this.program!.box + BOX[field] * 4;
    if (value !== undefined) this.w32(at, value);
    return value ?? this.u32(at);
  }

  private read = (address: number, length: number): Uint8Array | null => this.deps.memory.read(this.deps.region, { address, length })?.raw ?? null;
  private write = (address: number, bytes: Uint8Array): void => void this.deps.memory.write(this.deps.region, address, bytes);
  private u32 = (address: number): number => this.deps.memory.read(this.deps.region, { address, length: 4 })?.u32(address) ?? 0;
  private w32 = (address: number, value: number): void => this.write(address, new Uint8Array(Uint32Array.of(value >>> 0).buffer));
}
