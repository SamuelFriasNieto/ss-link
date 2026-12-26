// Un combate de la historia en pareja en Blanco y Negro (ADR 0038): pone el código en el juego, retiene el combate, lo
// convierte en uno de dos consolas contra dos entrenadores y deja cada partida con lo suyo. Los pasos van en guiones
// (generadores) que avanzan un poco en cada fotograma: cada llamada a una función del juego tarda al menos uno en volver.
import { type Memory, type MemoryPiece, type Unavailable, unavailable } from '@ss-link/core';
import {
  decodePartyPk5, type DuoBattle, type DuoChallenge, type DuoMove, type DuoOutcome, type DuoPacket, type DuoPhase, type DuoSettings, editPartyPk5, MON_AT, type PartyMon, PK5_PARTY_SIZE,
} from '@ss-link/family-pokemon';
import { CALLER_SIZE, freeMemory, inRam } from '@ss-link/system-nds';
import { BLOCK_SIZE as EXP_SIZE } from '../exp/code';
import type { PairHook } from '../exp/exp';
import { program as game } from '../game';
import { LEAGUE } from '../games/bw/league';
import type { Field as MapField } from '../overworld/field';
import { ROOM_SIZE } from '../overworld/room';
import { BOSSES, extrasFor, type Previous } from './difficulty';
import type { DuoCode } from './functions';
import { aheadOf, type Progress, seatOf } from './league';
import { BLOCK_SIZE, buildProgram, type Field, LOG_ENTRY, LOG_MAX, MARK, MAX_ARGS, PATIENCE, PHASE, type Program, QUEUE_SIZE, ROW, STAMP_AT, SYNC } from './program';
import { spareFor, type TrainerTeam } from './trainers';
import { type End, endPacket, type Gain, type Hello, helloPacket, isOrder, isSafe, OURS, PARTY_SIZE, prizePacket, readEnd, readHello, readOut, readPrize, readSync, sumGains, syncPacket, takeIn, targetOf } from './wire';

/** Cuánto espera el compañero a que su mapa quede libre. */
const JOIN_MS = 60_000;
/** Cuánto puede tardar el juego en hacer algo que se le pide, y cuánto el otro en contestar antes de empezar. */
const CALL_MS = 10_000;
const HELLO_MS = 30_000;
/** Lo que espera el compañero a que acabe también el juego del retado. Si la pareja se va, lo dice `partnerGone`. */
const END_MS = 10 * 60_000;
/** Cada cuánto se mira si queda alguien que pueda luchar: descifrar el equipo cuesta. */
const CHECK_MS = 1000;
/** Si el código no late en este tiempo, con el mapa en marcha, es que ya no está. */
const SILENCE_MS = 3000;

/** De la preparación de un combate. */
const SETUP = { rule: 0x04, scene: 0x08, sceneSize: 16, music: 0x18, musicSize: 4, parties: 0x24, trainers: 0x48, prize: 0x88, result: 0x8c };
/** Cuántos luchan a la vez por lado: 1, 2, 3, o 3 en rotación. */
const RULE = { single: 0, double: 1 };
const RESULT = { won: 1, lost: 2 };
/** Un evento: el que lo ha abierto, su función, su paso y sus datos; y en los de un combate, si al perder decide el guion. */
const EVENT = { parent: 0x00, func: 0x04, step: 0x08, data: 0x0c };
const EVENT_DATA = { scripted: 0x14, staysOnLoss: 0x18 };
const BATTLE_STEP = 4;
/** De la pantalla en marcha, sus datos: en un combate, su módulo. */
const SCREEN_DATA = 0x14;
/** En el módulo del combate: su preparación, de quién es cada puesto, el premio sin lo que lo multiplica, cuántos participan y cuántos son entrenadores del juego. */
const MODULE = { setup: 0x00, seats: 0x428, prize: 0x430, players: 0x46b, trainers: 0x471 };
const FOUR_SEATS = [0, 1, 2, 3];
/** De los Pokémon de más: 15 en cada IV, y de dónde salen sus PID. */
const EXTRA = { ivs: 0x1ef7bdef, pid: 0x40000000 };
/** El montón en el que el juego crea sus combates. */
const HEAP = 4;
const PARTY = { max: 6, count: 4, mons: 8 };
const TRAINER = { id: 0x00 };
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
  now?: () => number;
}

type Script = Generator<void, void>;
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
    | 'reading' | 'none' | null = null;
  private program: Program | null = null;
  private started = false;
  private heard = { beats: 0, at: -Infinity };
  private partner = false;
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

  constructor(private readonly deps: DuelDeps) {
    this.now = deps.now ?? (() => Date.now());
  }

  // ---- Lo que ve la aplicación

  available(): true | Unavailable {
    if (this.rom === 'none' || this.deps.exp.missing()) return unavailable('Esta versión del juego no permite los combates en pareja');
    if (this.deps.save() === null) return unavailable('Todavía no hay partida');
    if (!this.team().some((m) => m && !m.egg && m.hp > 0)) return unavailable('No te queda ningún Pokémon que pueda luchar');
    return true;
  }

  expect(partner: boolean): void {
    this.partner = partner;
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
    if (this.soloActive() && this.held()) return this.toughen();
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
    return !wild && !!teams && trainers.length >= 1 && trainers.length <= 2 && trainers.every((t) => (teams[t]?.mons.length ?? 0) > 0);
  }

  join(challenge: DuoChallenge): void {
    if (this.state !== 'idle' || this.available() !== true || this.inBattle() || !this.canLoad(challenge)) return;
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

  learn(pid: number, move: number, instead: number | null): void {
    const i = this.toLearn.findIndex((m) => m.pid === pid && m.move === move);
    if (i < 0) return;
    this.toLearn.splice(i, 1);
    if (instead === null || instead < 0 || instead > 3) return;
    this.chores.push(() => this.teach(pid, move, instead));
    for (const other of this.toLearn) if (other.pid === pid) other.knows = other.knows.with(instead, move);
  }

  exchange(received: readonly DuoPacket[]): DuoPacket[] {
    if (this.lost) this.giveUp();
    if (this.state === 'fighting' && !this.settled) {
      if (received.every(isSafe)) this.receive(received);
      else this.partnerGone();
    }
    this.keepAlive();
    if (!this.program || !this.started) return [];
    if (this.now() - this.checked.at >= CHECK_MS) this.checked = { at: this.now(), able: this.available() === true };
    this.box('armed', (this.partner || this.soloActive()) && this.state === 'idle' && this.checked.able ? 1 : 0);
    if (this.box('phase') === PHASE.held || this.box('settling')) this.box('patience', PATIENCE);
    // Un estado cargado mientras se esperaba a la pareja: el combate retenido ya no está, y el reto no vale.
    if ((this.state === 'challenged' || this.state === 'solo') && !this.held()) this.reset();
    if (this.state === 'idle' && this.box('phase') === PHASE.held) this.hold();
    // Y uno de mitad de un combate deja puesto un paso que ya no lleva nadie.
    else if (this.state === 'idle' && this.box('phase') >= PHASE.fight) this.box('phase', PHASE.idle);
    if (!this.script && this.chores.length > 0 && this.state === 'idle' && this.deps.field()?.busy === false) this.script = this.chores.shift()!();
    if (this.script) this.advance(this.script);
    if (this.linked) {
      this.collect();
      this.follow();
      this.keepPrize();
      this.deliver();
    }
    return this.outbox.splice(0);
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
      }
      else if (p.type === OURS.hello && p.from !== this.side) this.hello = readHello(p.data);
      else if (p.type === OURS.prize) this.prize = readPrize(p.data);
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
    return this.u32(event + EVENT.step) === BATTLE_STEP && this.box('settling') === 0 && inRam(this.u32(battleNet)) && (this.u32(orders) & 1) === 1 && inRam(this.u32(orders));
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
    if (this.state !== 'idle') {
      this.linked = false;
      if (this.state === 'solo') this.reset();
      else this.finish('void');
    }
    if (!field || field.busy || !(this.partner || this.soloActive())) return;
    this.program = this.install(rom.code);
    if (!this.program) return;
    this.started = true;
    this.heard = { beats: this.box('beats'), at: this.now() };
    this.watchEvents();
  }

  /** La función de los eventos de combate está en un trozo que el juego vuelve a cargar con el mapa. */
  private watchEvents(): void {
    const { address, bytes } = this.program!.events;
    if (this.u32(address) === this.code().event.func) this.deps.memory.writeCode(this.deps.region, [{ address, bytes }]);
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
    const trainers = this.trainersOf(setup);
    const { teams, names } = this.ready();
    // En un triple o en un rotatorio no hay sitio para otro jugador. Y los que el juego deja perder, los primeros, son de uno.
    if (this.u32(setup + SETUP.rule) > RULE.double || this.u32(this.box('data') + EVENT_DATA.staysOnLoss) !== 0 || trainers.length === 0 || !trainers.every((id) => teams[id]?.mons.length)) return void this.box('phase', PHASE.alone);
    const seat = seatOf(LEAGUE, trainers);
    const shared = seat && { seat, ...(this.progress()?.flag(LEAGUE.cleared) ? { cleared: true } : {}) };
    this.current = { trainers, names: trainers.map((id) => names[id] ?? ''), ...shared };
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
    yield* this.follows();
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
    const [first, second = 0] = this.current!.trainers;
    const event = yield* this.call(code.trainerEvent, [field.game, field.at, RULE.single, 0, first, second, 0]);
    const data = this.u32(event + EVENT.data);
    if (!inRam(event) || !inRam(data) || this.deps.field()?.busy !== false) return false;
    // Sin guion que lo siga: al perder, el juego lo lleva él mismo al Centro Pokémon.
    this.w32(data + EVENT_DATA.scripted, 0);
    this.w32(data + EVENT_DATA.staysOnLoss, 0);
    this.w32(event + EVENT.func, this.program!.event);
    this.box('event', event);
    this.box('data', data);
    this.box('setup', this.u32(data + 8));
    this.box('patience', PATIENCE);
    this.box('phase', PHASE.held);
    yield* this.call(code.startEvent, [field.game, event]);
    return true;
  }

  /** El combate retenido pasa a ser uno de dos consolas contra dos entrenadores. `harder`: en el retado, que manda el equipo de enfrente. */
  private *convert(setup: number, trainers: readonly number[], scene: Uint8Array, theirs: Hello, harder?: { settings: DuoSettings; level?: number }): Script {
    const { code } = this.ready();
    const program = this.program!;
    const data = this.u32(this.u32(this.deps.gamePointer) + game.data);
    const [first, second = first] = trainers;
    this.write(program.handle, new Uint8Array(program.slots - program.handle));
    for (const at of [program.out, program.in]) this.w32(at, 0);
    this.box('read', 0);
    yield* this.call(code.emptySetup, [setup]);
    yield* this.call(code.fillDuo, [setup, data, program.handle, 1, this.side * 2, first, second, HEAP]);
    yield* this.call(code.recorder, [setup, HEAP]);
    this.write(setup + SETUP.scene, scene.subarray(0, SETUP.sceneSize));
    this.write(setup + SETUP.music, scene.subarray(SETUP.sceneSize));
    this.oneFoe = trainers.length === 1;
    this.raised = harder !== undefined;
    const foes = trainers.map((id, i) => ({ id, party: this.u32(setup + SETUP.parties + (1 + 2 * i) * 4) }));
    if (harder) for (const { party, id } of foes) yield* this.grow(party, id, harder.settings, this.oneFoe ? 6 : 3);
    if (this.oneFoe) yield* this.lend(setup, data, first);
    if (harder) for (const { party, id } of foes) yield* this.raise(party, id, harder.settings, harder.level);
    const mine = this.deps.exp.mine();
    const pair = this.side === 0 ? [mine, theirs] : [theirs, mine];
    this.box('share0', pair[0].share);
    this.box('cap0', pair[0].cap);
    this.box('share2', pair[1].share);
    this.box('cap2', pair[1].cap);
    this.box('logged', 0);
    this.box('settling', 0);
    this.box('settled', 0);
    this.box('patience', PATIENCE);
    if (!this.deps.memory.writeCode(this.deps.region, program.link(this.side))) throw new GaveUp();
    this.linked = true;
    this.box('phase', PHASE.fight);
  }

  /** Un entrenador solo lleva los dos puestos de su lado. Si no tiene más que un Pokémon, se le presta otro parecido. */
  private *lend(setup: number, data: number, trainer: number): Script {
    const [party, other] = [1, 3].map((i) => this.u32(setup + SETUP.parties + i * 4));
    if (!inRam(party) || !inRam(other)) throw new GaveUp();
    if (this.u32(party + PARTY.count) !== 1) return;
    const { code, teams } = this.ready();
    const spare = spareFor(teams, trainer);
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
   * suyos: así saca a cualquiera de su equipo en cualquiera de los dos. Se dice cuando el juego ya ha repartido los puestos y aún
   * no los ha mirado, porque antes espera algo del otro. True si ya se le puede entregar lo que llega.
   */
  private sit(): boolean {
    if (this.seated) return true;
    const module = this.module();
    if (module === null || this.read(module + MODULE.seats, 4)?.join() !== FOUR_SEATS.join()) return false;
    if (this.oneFoe) {
      this.write(module + MODULE.seats, Uint8Array.of(0, 1, 2, 1));
      this.write(module + MODULE.players, Uint8Array.of(3));
      this.write(module + MODULE.trainers, Uint8Array.of(1));
    }
    // El suyo sale de los rivales de siempre: los subidos solo están en el juego del retado.
    if (this.side === 1) this.outbox.push(prizePacket(this.u32(module + MODULE.prize)));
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
      yield;
    }
    this.deps.exp.inPair(null);
    const setup = this.box('setup');
    const party = this.u32(setup + SETUP.parties);
    let end: End;
    if (this.side === 0) {
      const log = this.read(program.log, LOG_MAX * LOG_ENTRY)!;
      const gains = (who: 0 | 2) => sumGains(log, this.box('logged'), who, LOG_ENTRY, ROW);
      const won = this.u32(setup + SETUP.result) === RESULT.won;
      this.outbox.push(endPacket({ won, gains: gains(2) }));
      end = { won, gains: gains(0) };
    } else {
      end = yield* this.until(() => this.end, END_MS);
      this.w32(setup + SETUP.result, end.won ? RESULT.won : RESULT.lost);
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
    this.linked = false;
    this.deps.memory.writeCode(this.deps.region, program.link(this.side).map((piece) => this.ready().original(piece)));
    this.box('settled', 1);
    // No se espera a que el mapa quede libre: la escena del retado puede traer otro combate, y también se retiene.
    // Al perder sin guion, el evento no acaba: se convierte en el que lleva al Centro Pokémon.
    const event = this.box('event');
    while (this.box('phase') === PHASE.fight && this.u32(event + EVENT.func) === program.event && this.deps.field()?.busy !== false) yield;
    this.box('phase', PHASE.idle);
    this.box('settling', 0);
    this.wayBack = null;
    this.finish(end.won ? 'won' : 'lost', prize, exp);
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
    const slot = this.team().findIndex((m) => m?.pid === pid);
    if (save === null || slot < 0) return;
    yield* this.call(this.code().setMove, [save + game.save.party + PARTY.mons + slot * PK5_PARTY_SIZE, move, instead]);
  }

  private finish(result: DuoOutcome['result'], prize = 0, exp: NonNullable<DuoOutcome['exp']> = []): void {
    const { trainers, names } = this.current ?? { trainers: [], names: [] };
    const levels = exp.flatMap(({ name, level }) => (level === undefined ? [] : [{ name, level }]));
    this.ended = { result, trainers, names, prize, levels, ...(exp.length ? { exp } : {}) };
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
