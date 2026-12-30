// Un juego de X e Y de mentira para los combates en pareja: ejecuta de verdad el código que le mete `Duel` (con el intérprete de
// ARM), lleva el evento de un combate por sus pasos y, en el combate, habla por la conexión como el juego.
import { decodePartyPk6, editPartyPk6, type DuoPacket, type PartyMon, type TrainerTeam } from '@ss-link/family-pokemon';
import { rawPk6 } from '@ss-link/family-pokemon/testing';
import type { Fingerprint } from '@ss-link/system-3ds';
import { runArm } from '@ss-link/system-3ds/testing';
import { Duel } from '../duo-battle/duel';
import { DELIVER, EVENT_CLASS, GAME, NET, NET_FUNCTIONS, type NetFunction, ONE_FOE } from '../duo-battle/functions';
import { boxAt, EVENT, type Field, SETUP } from '../duo-battle/program';
import { program } from '../game';
import { readField } from '../overworld/field';
import { pokemon, started } from '../readers';
import { texts } from '../texts';
import { loadVersions } from '../versions';
import { BLOCK, FakeMap } from './fake-map';
import { GAME_DATA } from './fake-game';

const version = loadVersions()[0];
const STACK = 0x0ffe_f000;
/** Cada función del juego, en su sitio, con sitio de sobra detrás. */
const at = (from: number, prints: Record<string, Fingerprint>) => Object.fromEntries(Object.keys(prints).map((name, i) => [name, from + i * 0x100]));
const NET_AT = at(0x0042_0000, NET) as Record<NetFunction, number>;
const GAME_AT = at(0x0042_4000, GAME) as Record<keyof typeof GAME, number>;
const CREATE = 0x0042_8000;
/** La clase del evento, y lo que hace además de cada fotograma: borrarlo, si puede empezar, empezar y acabar. */
const [CLASS, ONE] = [0x0042_9000, 0x0042_9100];
export const ADDRESSES = { net: NET_AT, game: GAME_AT, eventClass: CLASS };
const EVENT_AT = 0x0a00_0000;
const SETUP_AT = EVENT_AT + EVENT.setup;
const [TRAINERS, PARTIES, MONS, HEAP, BUFFER] = [0x0a01_0000, 0x0a02_0000, 0x0a03_0000, 0x0a10_0000, 0x0a20_0000];
const BATTLE_CODE = 0x0070_0000;
/** En la pieza del combate, la función que entrega la experiencia; y lo que recibe: el equipo que lucha y la tabla. */
const DELIVER_AT = BATTLE_CODE + 0x400;
const [FIGHTERS, GAINS] = [0x0a30_0000, 0x0a30_2000];
const DELETE = 0x0042_9200;
const FINISHED = 8;

const MON = { pid: 0x18, exp: 0x10, move: 0x5a, level: 0xec, hp: 0xf0, maxHp: 0xf2, pp: 0x62 };
interface Mon {
  pid: number;
  level: number;
  hp?: number;
  species?: number;
  egg?: boolean;
  exp?: number;
  moves?: readonly number[];
}
export const mon = ({ pid, level, hp = 20, species = 653, egg = false, exp = level ** 3, moves }: Mon): Uint8Array =>
  editPartyPk6(rawPk6({ species, hp, egg }), (d) => {
    d.setUint32(MON.pid, pid, true);
    d.setUint32(MON.exp, exp, true);
    d.setUint8(MON.level, level);
    d.setUint16(MON.maxHp, 20 + level, true);
    if (moves) for (let i = 0; i < 4; i++) d.setUint16(MON.move + i * 2, moves[i] ?? 0, true);
  })!;
/** Con ese primer movimiento. */
const withMove = (raw: Uint8Array, move: number) => editPartyPk6(raw, (d) => d.setUint16(MON.move, move, true))!;
const team = (trainerClass: number, ...mons: [species: number, level: number][]): TrainerTeam => ({
  trainerClass,
  moves: false,
  mons: mons.map(([species, level]) => ({ species, level, form: 0 })),
});
/**
 * El 1 lleva uno solo; el 2, tres; el 3 y el 4, dos; el 5, de la clase del 1, tiene uno que prestarle. El 573, el 438 y el 324
 * son los de Beni, un jefe: del último, a este le tocan dos. El 269 es Malva, del Alto Mando.
 */
const TEAMS: (TrainerTeam | null)[] = Object.assign(
  [null, team(1, [504, 10]), team(2, [504, 11], [505, 12], [506, 13]), team(3, [504, 9], [505, 9]), team(3, [504, 8], [505, 8]), team(1, [519, 10])],
  {
    573: { ...team(4, [341, 7]), moves: true },
    438: team(4, [341, 16]),
    324: team(4, [663, 48], [407, 49], [342, 52]),
    269: team(5, [668, 63], [324, 63]),
  },
);
/** Los movimientos: los propios de un entrenador, los de su nivel al nacer, y los de su nivel cuando se le vuelven a poner. */
export const MOVES = { own: 1, born: 2, relearned: 3 };
/** Lo que aprende cualquiera, y a qué nivel. */
export const LEARNS = [
  { level: 9, id: 510 },
  { level: 10, id: 154 },
  { level: 12, id: 281 },
];
/** Lo que paga cada entrenador por nivel de su último Pokémon. */
const RATE = 10;

export class FakeDuo extends FakeMap {
  now = 0;
  readonly duel: Duel;
  /** Lo que ha cobrado o pagado en cada combate, y las veces que el propio evento le ha llevado al Centro Pokémon. */
  readonly paid: number[] = [];
  wentHome = 0;
  /** Los equipos y las órdenes que le han llegado por la conexión: de quién, qué. */
  readonly heard: [from: number, data: number[]][] = [];
  /** Por dónde va el combate: lo pone la prueba para acabarlo. */
  private result: number | null = null;
  private next = HEAP;
  canCheckpoint = true;
  /** Los Pokémon que ha creado y aún no ha borrado. */
  created = 0;
  /** El tope de nivel de este jugador. */
  cap: number | null = null;
  /** Cuántos sube la función del juego antes de dejar de hacer su trabajo. */
  raises = Infinity;

  constructor(mons: readonly Uint8Array[]) {
    super();
    this.party(mons);
    this.put(GAME_DATA + program.story.blocks.misc.memory, new Uint8Array(0x100));
    for (const [prints, places] of [
      [NET, NET_AT],
      [GAME, GAME_AT],
      [{ create: EVENT_CLASS.print }, { create: CREATE }],
    ] as [Record<string, Fingerprint>, Record<string, number>][])
      for (const [name, print] of Object.entries(prints)) print.forEach(({ value }, i) => this.w32(places[name] + i * 4, value));
    this.w32(CREATE + EVENT_CLASS.table, 0xe59f_0000); // ldr r0, [pc]
    this.w32(CREATE + EVENT_CLASS.table + 8, CLASS);
    for (let entry = 0; entry <= 0x14; entry += 4) this.w32(CLASS + entry, ONE);
    this.w32(CLASS + EVENT_CLASS.step, GAME_AT.eventStep);
    this.put(STACK - 0x1000, new Uint8Array(0x2000));
    this.put(EVENT_AT, new Uint8Array(0x1000));
    this.put(BUFFER, new Uint8Array(0x1000));
    Object.values(ONE_FOE).forEach(({ print }, i) => print.forEach(({ value }, j) => this.w32(BATTLE_CODE + i * 0x100 + j * 4, value)));

    DELIVER.forEach(({ value }, i) => this.w32(DELIVER_AT + i * 4, value));
    for (const at of [FIGHTERS, FIGHTERS + 0x1000, GAINS]) this.put(at, new Uint8Array(0x1000));

    const { calls } = this;
    calls.set(ONE, () => 1);
    calls.set(GAME_AT.trainerEvent, ([, data]) => this.createEvent(this.r16(data + 4), this.r16(data + 6)));
    calls.set(GAME_AT.eventStep, ([event]) => this.step(event));
    calls.set(GAME_AT.heap, () => HEAP);
    calls.set(GAME_AT.reserve, ([size]) => this.reserve(size));
    calls.set(GAME_AT.reserveBytes, ([size]) => this.reserve(size));
    calls.set(GAME_AT.newParty, ([where]) => where);
    calls.set(GAME_AT.newProfile, ([where]) => where);
    calls.set(GAME_AT.emptySetup, ([setup]) => this.put(setup, new Uint8Array(0x124)));
    calls.set(GAME_AT.againstTwo, (r) => this.against(r[2], r[3], this.r32(r[13] + 4)));
    calls.set(GAME_AT.clearMon, ([where]) => this.put(this.r32(where + 4), new Uint8Array(232)));
    calls.set(GAME_AT.addLevels, ([where, levels]) => {
      if (this.raises-- > 0)
        this.edit(where, (d) => {
          const level = d.getUint8(MON.level) + levels;
          d.setUint8(MON.level, level);
          d.setUint32(MON.exp, level ** 3, true);
          d.setUint16(MON.maxHp, 90, true);
        });
    });
    // Su nivel sale de la experiencia, y sus PS máximos, del nivel: los que tiene suben lo mismo, aunque esté debilitado.
    calls.set(GAME_AT.setExp, ([where, exp]) =>
      this.edit(where, (d) => {
        const level = Math.floor(Math.cbrt(exp) + 1e-9);
        d.setUint32(MON.exp, exp, true);
        d.setUint8(MON.level, level);
        d.setUint16(MON.hp, d.getUint16(MON.hp, true) + 20 + level - d.getUint16(MON.maxHp, true), true);
        d.setUint16(MON.maxHp, 20 + level, true);
      }),
    );
    calls.set(GAME_AT.setMove, ([where, slot, move]) => this.edit(where, (d) => (d.setUint16(MON.move + slot * 2, move, true), d.setUint8(MON.pp + slot, 15))));
    calls.set(GAME_AT.levelMoves, ([where]) => this.edit(where, (d) => d.setUint16(MON.move, MOVES.relearned, true)));
    this.w32(version.pokemonClass + 8, DELETE);
    calls.set(DELETE, () => void this.created--);
    calls.set(GAME_AT.newMon, ([where, , data]) => {
      this.created++;
      this.object(
        where,
        this.reserve(0x200),
        withMove(mon({ pid: this.r32(data + 0x10), species: this.r16(data + 0x18), level: this.r16(data + 0x1c) }), MOVES.born),
      );
      return where;
    });
    calls.set(GAME_AT.addMon, ([party, one]) => {
      const count = this.bytes(party + program.partyCount, 1)[0];
      const [to, from] = [this.r32(party + count * 4), one];
      this.put(this.r32(to + 4), this.bytes(this.r32(from + 4), 232));
      this.put(this.r32(to + 8), this.bytes(this.r32(from + 8), 28));
      this.put(party + program.partyCount, [count + 1]);
    });

    this.memory.checkpoint = () => {
      if (!this.canCheckpoint) return null;
      const kept = [...this.pages].map(([page, bytes]) => [page, bytes.slice()] as const);
      return { back: () => (this.pages.clear(), kept.forEach(([page, bytes]) => this.pages.set(page, bytes.slice())), (this.result = null), true) };
    };
    const game = { memory: this.memory, region: 'main', version, texts: texts.es };
    this.duel = new Duel(game, {
      now: () => this.now,
      end: () => BLOCK,
      trainers: async () => ({ teams: TEAMS, previous: new Map() }),
      field: () => (typeof started(game) === 'number' ? readField(game) : null),
      cap: () => this.cap,
      learns: async () => LEARNS,
    });
  }

  private readonly game = { memory: this.memory, region: 'main', version, texts: texts.es };
  private reserve(size: number): number {
    const where = this.next;
    this.next += (size + 15) & ~15;
    this.put(where, new Uint8Array(size));
    return where;
  }
  /** Un equipo del combate: los punteros, la cantidad y cada Pokémon en su objeto. */
  private fill(seat: number, mons: readonly Uint8Array[]): void {
    const party = PARTIES + seat * 0x100;
    this.w32(SETUP_AT + SETUP.parties + seat * 4, party);
    for (let i = 0; i < program.partySize; i++) {
      const where = MONS + (seat * program.partySize + i) * 0x200;
      this.w32(party + i * 4, where);
      this.object(where, where + 0x10, mons[i]);
    }
    this.w32(party + program.partyCount, mons.length);
  }
  /** Un Pokémon en su objeto: a qué clase es, y dónde están sus dos trozos. */
  private object(where: number, data: number, raw?: Uint8Array): void {
    this.w32(where, version.pokemonClass);
    this.w32(where + 4, data);
    this.w32(where + 8, data + 0xf0);
    this.put(data, raw?.subarray(0, 232) ?? new Uint8Array(232));
    this.put(data + 0xf0, raw?.subarray(232) ?? new Uint8Array(28));
  }
  private edit(where: number, change: (data: DataView) => void): void {
    const raw = editPartyPk6(Uint8Array.from([...this.bytes(this.r32(where + 4), 232), ...this.bytes(this.r32(where + 8), 28)]), change)!;
    this.put(this.r32(where + 4), raw.subarray(0, 232));
    this.put(this.r32(where + 8), raw.subarray(232));
  }
  /** Un acompañante de la historia, en el puesto que sería del compañero. */
  companion = () => this.w32(SETUP_AT + SETUP.parties + 2 * 4, PARTIES);
  prizeTimes = () => new Float32Array(Uint32Array.of(this.r32(SETUP_AT + SETUP.prizeTimes)).buffer)[0];

  private against(first: number, second: number, rule: number): void {
    this.put(SETUP_AT, [1, rule]);
    this.w32(SETUP_AT + SETUP.money, 500);
    this.w32(SETUP_AT + SETUP.prizeTimes, 0x3f80_0000); // 1
    this.fill(0, this.raws(this.r32(this.r32(this.r32(version.gamePointer) + program.running) + program.party)));
    [first, second].forEach((id, i) => {
      const [seat, trainer] = [1 + i * 2, TRAINERS + i * 0x100];
      this.w32(SETUP_AT + SETUP.trainers + seat * 4, id ? trainer : 0);
      if (!id) return;
      this.w32(trainer + 0x08, id);
      this.put(trainer + 0x17, [RATE]);
      this.w32(trainer + 0x28, trainer + 0x40);
      this.w32(trainer + 0x44, trainer + 0x60);
      this.put(
        trainer + 0x60,
        [...`T${id}\0`].flatMap((c) => [c.charCodeAt(0), 0]),
      );
      this.fill(
        seat,
        TEAMS[id]!.mons.map((m, slot) =>
          withMove(mon({ pid: 100 * id + slot, level: m.level, species: m.species }), TEAMS[id]!.moves ? MOVES.own : MOVES.born),
        ),
      );
    });
  }
  private createEvent(first: number, second: number): number {
    this.put(EVENT_AT, new Uint8Array(0x1000));
    this.w32(EVENT_AT, CLASS);
    this.against(first, second, second && second !== first ? 1 : 0);
    this.result = null;
    this.startEvent(EVENT_AT);
    return EVENT_AT;
  }

  /** Un entrenador, o dos, retan al jugador. `script`: lo abre un guion, que sigue después. */
  challenge(first: number, second = 0, { rule = second ? 1 : 0, canLose = 0, marks = 0, foe = 1, script = 0 } = {}): void {
    this.createEvent(first, second);
    this.put(
      SETUP_AT + SETUP.scene,
      Array.from({ length: 24 }, (_, i) => i + 1),
    );
    this.put(SETUP_AT, [foe, rule]);
    this.w32(SETUP_AT + SETUP.marks, marks);
    this.put(EVENT_AT + EVENT.canLose, [canLose]);
    this.scripted = script;
  }
  private scripted = 0;

  /** Lo que hace el juego en cada fotograma del combate. Devuelve 1 al acabar. */
  private step(event: number): number {
    if (this.scripted) this.w32(event + EVENT.script, this.scripted);
    const step = this.r32(event + EVENT.step);
    const go = (to: number) => (this.w32(event + EVENT.step, to), 0);
    if (step === 0) {
      this.modules('DllBattle');
      this.w32(0x006a_5300, BATTLE_CODE);
      this.w32(0x006a_5304, 0x500);
      this.w32(event + 0x300, 0);
      return go(1);
    }
    if (step === 1) {
      if (this.bytes(SETUP_AT + SETUP.linked, 1)[0]) this.talk(event + 0x300);
      if (this.result === null) return 0;
      this.put(SETUP_AT + SETUP.result, [this.result]);
      if (this.result !== 1) this.w32(SETUP_AT + SETUP.money, -80);
      return go(EVENT.end);
    }
    if (step === EVENT.end) {
      this.paid.push(this.r32(SETUP_AT + SETUP.money) | 0);
      return go(5);
    }
    if (step === 5) {
      const won = this.bytes(SETUP_AT + SETUP.result, 1)[0] === 1;
      if (!won && this.bytes(event + EVENT.goesHome, 1)[0]) this.wentHome++;
      this.party(this.raws(PARTIES));
      this.modules('DllField');
      return go(FINISHED);
    }
    this.w32(event + EVENT.script, 0);
    return 1;
  }

  /** Llama a una de las funciones de la conexión, como el juego. */
  net(name: NetFunction, args: readonly number[] = [], stack: readonly number[] = []): number {
    const r = new Uint32Array(16);
    r.set(args);
    r[13] = STACK;
    stack.forEach((v, i) => this.w32(STACK + i * 4, v));
    runArm({ r, load32: this.r32, store32: this.w32, calls: this.calls }, NET_AT[name], { maxSteps: 40_000 });
    return r[0];
  }
  /** Se esperan en el primer punto, cada uno manda la suya y recibe las dos. */
  private talk(stage: number): void {
    const now = this.r32(stage);
    const point = 1;
    if (now === 0 && this.net('ready')) {
      this.net('wait', [0, point]);
      this.w32(stage, 1);
    } else if (now === 1 && this.net('waited', [0, point])) {
      this.w32(BUFFER, 7 + this.net('myId'));
      this.net('send', [0, BUFFER, 4, 1]);
      this.w32(stage, 2);
    } else if (now === 2) {
      while (this.net('receive', [0, BUFFER + 0x10, BUFFER + 0x20, 4], [1, BUFFER + 0x14]))
        this.heard.push([this.r32(BUFFER + 0x10), [...this.bytes(BUFFER + 0x20, this.r16(BUFFER + 0x14))]]);
    }
  }

  /**
   * Cae un rival: el juego entrega la experiencia a los de este jugador, cada uno por su sitio en el equipo, en el orden en que
   * estén en el campo. Devuelve lo que contesta la función: 0 si no ha dado nada.
   */
  defeat(...gains: { slot: number; exp: number; evs?: number[] }[]): number {
    const seat = this.setupByte(SETUP.seat);
    gains.forEach(({ slot, exp, evs = [0, 0, 0, 0, 0, 0] }, i) => {
      const fighter = FIGHTERS + 0x100 + i * 0x200;
      this.w32(FIGHTERS + i * 4, fighter);
      this.put(fighter + 0x19, [seat * 3 + slot]); // de seis en seis: los del compañero, desde el 6
      this.w32(GAINS + i * 20, exp);
      evs.forEach((n, k) => this.w16(GAINS + i * 20 + 4 + k * 2, n));
    });
    this.put(FIGHTERS + program.partyCount, [gains.length]);
    const r = new Uint32Array(16);
    r.set([0, FIGHTERS, GAINS]);
    r[13] = STACK;
    runArm({ r, load32: this.r32, store32: this.w32, calls: this.calls }, DELIVER_AT, { maxSteps: 4000 });
    return r[0];
  }

  /** El combate acaba así, y su equipo, así. */
  endBattle(result: 0 | 1, mons?: readonly Uint8Array[]): void {
    if (mons) this.fill(0, mons);
    this.result = result;
  }

  private raws = (party: number): Uint8Array[] => Array.from({ length: this.r32(party + program.partyCount) }, (_, i) => pokemon(this.game, party + i * 4)!);
  private read = (party: number): PartyMon[] => this.raws(party).map((raw) => decodePartyPk6(raw)!);
  /** El equipo de un puesto del combate, y el de la partida. */
  side = (seat: number) => this.read(this.r32(SETUP_AT + SETUP.parties + seat * 4));
  team = () => this.read(this.r32(this.r32(this.r32(version.gamePointer) + program.running) + program.party));
  setup = (offset: number) => this.r32(SETUP_AT + offset);
  setupByte = (offset: number) => this.bytes(SETUP_AT + offset, 1)[0];
  box = (field: Field) => this.r32(boxAt(field));
  setBox = (field: Field, value: number) => this.w32(boxAt(field), value);
  battleWord = (piece: keyof typeof ONE_FOE) => this.r32(BATTLE_CODE + Object.keys(ONE_FOE).indexOf(piece) * 0x100 + ONE_FOE[piece].at);
  /** Otra versión de la pieza del combate. */
  otherBattle = () => this.put(BATTLE_CODE, new Uint8Array(0x500));
  /** Las funciones de la conexión son las del juego. */
  clean = () => NET_FUNCTIONS.every((name) => NET[name].every(({ value }, i) => this.r32(NET_AT[name] + i * 4) === value));

  frame(received: readonly DuoPacket[] = []): DuoPacket[] {
    this.now += 33;
    this.tick();
    return this.duel.exchange(received);
  }
}
