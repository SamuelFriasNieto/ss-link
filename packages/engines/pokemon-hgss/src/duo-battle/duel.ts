// Un combate de la historia en pareja (ADR 0038): pone el código en el juego, retiene el combate, lo convierte en uno de
// dos conectados contra dos entrenadores, y deja cada partida con lo suyo. Los pasos van en guiones (generadores) que
// avanzan un poco en cada fotograma: cada llamada a una función del juego tarda al menos uno en volver.
import { type Memory, type MemoryView, type Unavailable, unavailable } from '@ss-link/core';
import { decodePartyPk4, decodeText4, type DuoBattle, type DuoChallenge, type DuoOutcome, type DuoPacket, type DuoPhase, type PartyMon } from '@ss-link/family-pokemon';
import { CODE_PART, inRam } from '../code-finder';
import { CALLER_SIZE, freeMemory, type GameCaller } from '../overworld/game-call';
import type { FieldWatch } from '../overworld/field-watch';
import { type BattleCode, findBattleCode, unpackCode } from './functions';
import { BLOCK_SIZE, BOX, buildProgram, CALL, DUO_TYPE, FOUND, isOurs, MAX_ARGS, PARTY, PHASE, PROFILE_SIZE, type Program, REPLACED_FUNCTIONS, SETUP, TASK, TICK_PRIORITY, TRAINER_SIZE } from './program';
import { StandIn } from './stand-in';
import { type GamePacket, readOut, takeIn } from './wire';

const PARTY_SIZE = PARTY.mons + PARTY.max * PARTY.mon;
/** Cuántos lleva cada uno. */
const TEAM = 3;
/** El monte de memoria que el juego usa para la conexión, dentro de cuál y su tamaño; y el del mapa. */
const LINK_HEAP = { id: 15, parent: 3, size: 0x7080 };
const FIELD_HEAP = 11;
/** El modo de reglas que usa el juego para cuatro combatientes. */
const FOUR_PLAYERS = 14;
/** En el mapa (`FieldSystem`): la partida y la tarea en marcha. */
const FIELD = { save: 0x0c, task: 0x10 };
/** En la tabla de paquetes, el combate en marcha; y en él, sus Pokémon en el campo. */
const COMMANDS_OWNER = 8;
const BATTLERS = 0x34;
/** Y los equipos de los cuatro. */
const BATTLE_PARTIES = 0x68;
/** En un entrenador, su nombre. */
const TRAINER_NAME = { at: 0x14, chars: 8 };

/** Fotogramas del juego entre un «todos han llegado» y lo siguiente. */
const PAUSE_BEATS = 2;
/** Si el código no da señales en este tiempo con el mapa en marcha, es que ya no está. */
const SILENCE_MS = 3000;
/** Cada cuánto se mira si queda alguien que pueda luchar. */
const CHECK_MS = 1000;
/** Cuánto espera el compañero a que su mapa quede libre. */
const JOIN_MS = 60_000;
/** Cuánto puede tardar el juego en hacer algo que se le pide con el combate parado. */
const CALL_MS = 10_000;

export interface DuelDeps {
  memory: Memory;
  region: string;
  watch: FieldWatch;
  /** Para poner en marcha el código la primera vez. */
  caller: GameCaller;
  /** Dónde están el equipo y la ficha en la partida, o null si no hay partida. */
  save(): { party: number; profile: number } | null;
  now?: () => number;
}

type Script = Generator<void, void>;
class GaveUp extends Error {}

export class Duel implements DuoBattle {
  private readonly now: () => number;
  private code: BattleCode | null = null;
  private missing: string[] | null = null;
  private program: Program | null = null;
  /** Ya se ha pedido al juego que ponga en marcha el código. */
  private started = false;
  private heard = { beats: 0, at: -Infinity };
  private partner = false;
  /** Si se puede luchar: descifrar el equipo cuesta, y no hace falta en cada fotograma. */
  private checked = { at: -Infinity, able: false };

  private state: DuoPhase = 'idle';
  private current: DuoChallenge | null = null;
  private script: Script | null = null;
  private side = 0;
  private inbox: GamePacket[] = [];
  private outbox: GamePacket[] = [];
  /** Lo que ha salido y aún no ha vuelto: si el otro se va, no volverá. */
  private flying: GamePacket[] = [];
  private pausedAt: number | null = null;
  private battlers = false;
  private before: { party: Uint8Array; profile: Uint8Array } | null = null;
  private ended: DuoOutcome | null = null;
  private gone = false;
  private standIn = new StandIn();
  /** Siendo el compañero: el momento de antes de unirse, para volver a él si el retado se va. */
  private wayBack: { back(): boolean } | null = null;

  constructor(private readonly deps: DuelDeps) {
    this.now = deps.now ?? (() => Date.now());
  }

  available(): true | Unavailable {
    if (this.missing) return unavailable('Esta versión del juego no permite los combates en pareja');
    if (!this.deps.save()) return unavailable('Todavía no hay partida');
    if (this.team().length === 0) return unavailable('No te queda ningún Pokémon que pueda luchar');
    return true;
  }

  expect(partner: boolean): void {
    this.partner = partner;
  }

  phase = (): DuoPhase => this.state;
  challenge = (): DuoChallenge | null => (this.state === 'challenged' ? this.current : null);

  outcome(): DuoOutcome | null {
    const out = this.ended;
    this.ended = null;
    return out;
  }

  fightAlone(): void {
    if (this.state !== 'challenged') return;
    this.box('phase', PHASE.alone);
    this.reset();
  }

  fightTogether(): void {
    if (this.state !== 'challenged') return;
    this.state = 'fighting';
    this.script = this.asChallenged();
  }

  join(challenge: DuoChallenge): void {
    if (this.state !== 'idle' || this.available() !== true) return;
    this.state = 'joining';
    this.current = challenge;
    this.script = this.asPartner();
  }

  cancel(): void {
    if (this.state === 'joining') this.reset();
  }

  partnerGone(): void {
    if (this.state === 'joining') this.reset();
    if (this.state !== 'fighting') return;
    if (this.side === 0) this.gone = true;
    else if (this.wayBack?.back()) {
      // El combate lo decide el juego que se ha ido: este vuelve a su mapa, como si no se hubiera unido.
      this.script = null;
      this.finish('void');
    }
  }

  exchange(received: readonly DuoPacket[]): DuoPacket[] {
    this.receive(received);
    this.keepAlive();
    if (!this.program || !this.started) return [];
    if (this.now() - this.checked.at >= CHECK_MS) this.checked = { at: this.now(), able: this.available() === true };
    this.box('armed', this.partner && this.state === 'idle' && this.checked.able ? 1 : 0);
    if (this.state === 'idle' && this.box('phase') === PHASE.held) this.hold();
    if (this.script) this.advance(this.script);
    if (this.state === 'fighting') {
      this.collect();
      if (this.gone) this.answerAlone();
      this.deliver();
    }
    this.flying.push(...this.outbox);
    return this.outbox.splice(0);
  }

  private receive(packets: readonly GamePacket[]): void {
    for (const p of packets) {
      this.standIn.see(p);
      if (p.from === this.side) this.flying.shift(); // vuelven en el orden en que salieron
    }
    this.inbox.push(...packets);
  }

  /** El otro se ha ido: lo de este juego ya no sale, y se contesta aquí mismo. */
  private answerAlone(): void {
    this.receive([...this.flying.splice(0), ...this.outbox.splice(0)]);
    this.receive(this.standIn.answers(() => this.partnerReplacement()));
  }

  /** El primero del compañero que siga en pie. */
  private partnerReplacement(): number {
    const battle = this.u32(this.u32(this.code!.commandsPointer) + COMMANDS_OWNER);
    const mons = this.monsAt(this.u32(battle + BATTLE_PARTIES + 2 * 4));
    return Math.max(0, mons.findIndex((m) => m !== null && !m.egg && m.hp > 0));
  }

  // ---- El código dentro del juego

  /** Lo pone si hace falta, con el mapa libre, y comprueba que sigue ahí: un estado de guardado puede no traerlo. */
  private keepAlive(): void {
    if (this.missing) return;
    if (this.program && this.started && isOurs(this.u32(this.program.base))) {
      const beats = this.box('beats');
      if (beats !== this.heard.beats) this.heard = { beats, at: this.now() };
      if (this.now() - this.heard.at < SILENCE_MS || !this.deps.watch.read()) return;
    }
    // No está (aún, o porque se ha cargado un estado de antes): lo que hubiera en marcha, tampoco.
    this.started = false;
    if (this.state !== 'idle') this.finish('void');
    const field = this.deps.watch.read();
    if (!field || field.busy || (!this.partner && this.state === 'idle') || this.deps.caller.running()) return;
    if (!this.code) {
      const view = this.deps.memory.read(this.deps.region, CODE_PART);
      const found = view && (this.alreadyThere(view) ?? findBattleCode(view));
      if (!found) return;
      if ('missing' in found) {
        this.missing = found.missing;
        return;
      }
      this.code = found;
    }
    this.program = this.install(this.code);
    if (!this.program) return;
    this.started = this.deps.caller.start(field.playerTask, { func: this.code.fn.startTask, args: [this.program.tick, 0, TICK_PRIORITY] });
    this.heard = { beats: this.box('beats'), at: this.now() };
  }

  /** Dónde va nuestro bloque: al final de la memoria libre, justo delante de `GameCaller`. */
  private place(): number | null {
    const free = freeMemory(this.u32);
    const base = ((free?.to ?? 0) - CALLER_SIZE - BLOCK_SIZE) & ~0xf;
    return free && base >= free.from ? base : null;
  }

  /** Lo que se encontró en otra sesión, si el juego ya trae nuestro código dentro de un estado guardado. */
  private alreadyThere(view: MemoryView): BattleCode | null {
    const base = this.place();
    if (base === null || !isOurs(this.u32(base))) return null;
    return unpackCode(Array.from({ length: FOUND.words }, (_, i) => this.u32(base + FOUND.at + i * 4)), view, REPLACED_FUNCTIONS);
  }

  private install(code: BattleCode): Program | null {
    const base = this.place();
    if (base === null) return null;
    const now = this.read(base, BLOCK_SIZE);
    if (!now) return null;
    if (!isOurs(this.u32(base)) && now.some((b) => b !== 0)) return null;
    const program = buildProgram(code, base);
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
      this.abandon();
    }
  }

  /** Algo no ha ido como debía antes de empezar el combate: el retado pelea a solas, y el compañero sigue en su mapa. */
  private abandon(): void {
    this.box('active', 0);
    this.box('phase', this.side === 0 ? PHASE.alone : PHASE.idle);
    this.finish('void');
  }

  /** Un entrenador ha retado al jugador, y el combate espera. */
  private hold(): void {
    const setup = this.box('setup');
    const ids = [1, 3].map((i) => this.u32(setup + SETUP.trainerIds + i * 4)).filter((id, i, all) => id !== 0 && all.indexOf(id) === i);
    this.side = 0;
    this.current = { trainers: ids, names: ids.map((_, i) => this.trainerName(setup, i === 0 ? 1 : 3)) };
    this.state = 'challenged';
  }

  private *asChallenged(): Script {
    const { fn } = this.ready();
    const setup = this.box('setup');
    const own = this.u32(setup + SETUP.parties);
    const [foes, others] = [1, 3].map((i) => this.u32(setup + SETUP.parties + i * 4));
    this.remember();
    this.write(own, this.teamParty());
    if (this.current!.trainers.length < 2) this.split(setup, foes, others);
    yield* this.call(fn.allySide, [setup]);
    yield* this.connect();
    this.become(setup, 0);
    this.box('phase', PHASE.fight);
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
        task = (yield* this.call(fn.createFieldTask, [field.at, this.program!.wait, 0], { address: field.at + FIELD.task, value: 0 })) ?? 0;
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
    const setup = yield* this.need(fn.newSetup, [FIELD_HEAP, DUO_TYPE]);
    this.write(this.program!.slots, Uint8Array.from({ length: PARTY.max }, (_, i) => (this.team()[i] ?? -1) + 1));
    yield* this.call(fn.fillLinkSetup, [setup, field.at, this.program!.slots]);
    const [first, second = first] = this.current!.trainers;
    this.w32(setup + SETUP.trainerIds + 4, first);
    this.w32(setup + SETUP.trainerIds + 12, second);
    // Los equipos de verdad llegan del retado: esto es para la entrada y la música de ese entrenador.
    yield* this.call(fn.loadTrainers, [setup, this.u32(field.at + FIELD.save), FIELD_HEAP]);
    yield* this.connect();
    const transition = (yield* this.call(fn.transition, [setup])) ?? 0;
    const music = (yield* this.call(fn.music, [setup])) ?? 0;
    const encounter = yield* this.need(fn.newEncounter, [setup, transition, music, 0]);
    this.become(setup, 1);
    this.box('setup', setup);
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
    yield* this.call(fn.syncInit, [LINK_HEAP.id]);
    this.w32(this.program!.out, 0);
    this.w32(this.program!.in, 0);
    this.inbox = [];
    this.flying = [];
    this.standIn = new StandIn();
    this.pausedAt = null;
    this.battlers = false;
    this.box('side', this.side);
    this.box('active', 1);
  }

  private become(setup: number, side: number): void {
    this.w32(setup + SETUP.type, DUO_TYPE);
    for (let i = 0; i < 4; i++) this.w32(setup + SETUP.positions + i * 4, i);
    this.write(setup + SETUP.side, Uint8Array.of(side, 0, FOUR_PLAYERS));
    const save = this.deps.save();
    if (!save) throw new GaveUp();
    this.box('party', save.party);
    this.box('profile', save.profile);
  }

  /** Espera a que el combate acabe y el jugador esté de vuelta, recoge lo de la conexión y comprueba la partida. */
  private *untilBack(): Generator<void, void> {
    while (this.box('phase') !== PHASE.done) {
      if (this.box('phase') === PHASE.idle) return this.finish('void'); // se ha cargado un estado de antes del combate
      yield;
    }
    const result = this.box('result');
    // Lo que quede por mandar al otro sale ya: lo que hace falta para que su juego también acabe.
    while (this.u32(this.program!.out) > 0) yield;
    this.box('active', 0);
    this.box('phase', PHASE.idle);
    this.check();
    this.finish(result === 1 ? 'won' : 'lost');
    const { fn } = this.ready();
    yield* this.call(fn.freeCommands, []);
    yield* this.call(fn.syncFree, []);
    yield* this.call(fn.destroyHeap, [LINK_HEAP.id]);
  }

  private finish(result: DuoOutcome['result']): void {
    const { trainers, names } = this.current ?? { trainers: [], names: [] };
    this.ended = { result, trainers, names };
    this.reset();
  }

  /** Deja de estar en nada. El guion sigue si aún tiene que recoger. */
  private reset(): void {
    if (this.state === 'joining' || this.state === 'challenged') this.script = null;
    this.state = 'idle';
    this.current = null;
    this.gone = false;
    this.wayBack = null;
    this.inbox = [];
  }

  // ---- La partida

  private remember(): void {
    const save = this.deps.save();
    const [party, profile] = [save && this.read(save.party, PARTY_SIZE), save && this.read(save.profile, PROFILE_SIZE)];
    if (!party || !profile) throw new GaveUp();
    this.before = { party, profile };
  }

  /** La red de seguridad: si la ficha o quiénes son los Pokémon no son los de antes, vuelve todo a como estaba. */
  private check(): void {
    const save = this.deps.save();
    const { before } = this;
    this.before = null;
    if (!save || !before) return;
    const who = (party: Uint8Array) => {
      const dv = new DataView(party.buffer, party.byteOffset);
      return Array.from({ length: PARTY.max }, (_, i) => dv.getUint32(PARTY.mons + i * PARTY.mon, true)).join() + dv.getUint32(PARTY.count, true);
    };
    const [party, profile] = [this.read(save.party, before.party.length), this.read(save.profile, before.profile.length)];
    const nameAndId = (p: Uint8Array) => p.subarray(0, 20).join();
    if (party && profile && who(party) === who(before.party) && nameAndId(profile) === nameAndId(before.profile)) return;
    this.write(save.party, before.party);
    this.write(save.profile, before.profile);
  }

  private partyMons(): (PartyMon | null)[] {
    const save = this.deps.save();
    return save ? this.monsAt(save.party) : [];
  }

  private monsAt(address: number): (PartyMon | null)[] {
    const raw = this.read(address, PARTY_SIZE);
    if (!raw) return [];
    const count = new DataView(raw.buffer, raw.byteOffset).getUint32(PARTY.count, true);
    return Array.from({ length: Math.min(count, PARTY.max) }, (_, i) => decodePartyPk4(raw.slice(PARTY.mons + i * PARTY.mon, PARTY.mons + (i + 1) * PARTY.mon)));
  }

  /** Los huecos de los que luchan: los tres primeros que puedan. */
  private team = (): number[] =>
    this.partyMons().flatMap((mon, i) => (mon && !mon.egg && mon.hp > 0 ? [i] : [])).slice(0, TEAM);

  /** Un equipo solo con ellos. */
  private teamParty(): Uint8Array {
    const { party } = this.before!;
    const out = new Uint8Array(party.length);
    const slots = this.team();
    new DataView(out.buffer).setUint32(PARTY.capacity, PARTY.max, true);
    new DataView(out.buffer).setUint32(PARTY.count, slots.length, true);
    slots.forEach((slot, i) => out.set(party.subarray(PARTY.mons + slot * PARTY.mon, PARTY.mons + (slot + 1) * PARTY.mon), PARTY.mons + i * PARTY.mon));
    return out;
  }

  /** Un entrenador solo reparte su equipo entre los dos lados. Con uno solo, hay otro igual en el de al lado. */
  private split(setup: number, foes: number, others: number): void {
    const count = this.u32(foes + PARTY.count);
    if (count < 1 || count > PARTY.max) throw new GaveUp();
    const here = Math.ceil(count / 2);
    const there = Math.max(1, count - here);
    const from = foes + PARTY.mons + (count > 1 ? here : 0) * PARTY.mon;
    this.write(others + PARTY.mons, this.read(from, there * PARTY.mon)!);
    this.w32(others + PARTY.capacity, PARTY.max);
    this.w32(others + PARTY.count, there);
    this.w32(foes + PARTY.count, here);
    this.w32(setup + SETUP.trainerIds + 12, this.u32(setup + SETUP.trainerIds + 4));
    this.write(setup + SETUP.trainers + 3 * TRAINER_SIZE, this.read(setup + SETUP.trainers + TRAINER_SIZE, TRAINER_SIZE)!);
  }

  private trainerName(setup: number, which: number): string {
    const raw = this.read(setup + SETUP.trainers + which * TRAINER_SIZE + TRAINER_NAME.at, TRAINER_NAME.chars * 2)!;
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
    const { bytes, pause } = takeIn(this.inbox, { commands: commands !== 0, battlers: this.hasBattlers(commands) });
    if (bytes.length === 0) return;
    this.write(program.in + 4, bytes);
    this.w32(program.in, bytes.length);
    if (pause) this.pausedAt = beats;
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
