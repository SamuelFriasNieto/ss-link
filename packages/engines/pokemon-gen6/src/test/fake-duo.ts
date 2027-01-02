// Un juego de mentira para los combates en pareja: ejecuta de verdad el código que le mete `Duel` (con el intérprete de
// ARM), lleva el evento de un combate por sus pasos y, en el combate, habla por la conexión como el juego.
import { decodePartyPk6, editPartyPk6, emptyPk6, type DuoPacket, type PartyMon, type TrainerTeam } from '@ss-link/family-pokemon';
import { rawPk6 } from '@ss-link/family-pokemon/testing';
import type { Fingerprint } from '@ss-link/system-3ds';
import { runArm } from '@ss-link/system-3ds/testing';
import { Duel } from '../duo-battle/duel';
import { DELIVER, EVENT_STEP, EVENTS, GAME, NET, NET_FUNCTIONS, type NetFunction, ONE_FOE, ROLL, type RollQuestion, VERSUS_EXP } from '../duo-battle/functions';
import { boxAt, EVENT, type Field, NEW_MON, POWER_LEVEL, SETUP } from '../duo-battle/program';
import { readField } from '../overworld/field';
import { pokemon, started } from '../readers';
import { texts } from '../texts';
import { BLOCK, FakeMap } from './fake-map';
import { GAME_DATA, XY } from './fake-game';

const STACK = 0x0ffe_f000;
/** Cada función del juego, en su sitio, con sitio de sobra detrás. */
const at = (from: number, prints: Record<string, Fingerprint>) => Object.fromEntries(Object.keys(prints).map((name, i) => [name, from + i * 0x100]));
const NET_AT = at(0x0042_0000, NET) as Record<NetFunction, number>;
const GAME_AT = { trainerEvent: 0x0042_4000, ...at(0x0042_4100, GAME) } as Record<keyof typeof GAME | 'trainerEvent', number>;
const CREATE = 0x0042_8000;
/** La clase del evento, y lo que hace además de cada fotograma: borrarlo, si puede empezar, empezar y acabar. */
const [CLASS, ONE] = [0x0042_9000, 0x0042_9100];
export const ADDRESSES = { net: NET_AT, game: GAME_AT, eventClass: CLASS };
const EVENT_AT = 0x0a00_0000;
const [TRAINERS, PARTIES, MONS, HEAP, BUFFER] = [0x0a01_0000, 0x0a02_0000, 0x0a03_0000, 0x0a10_0000, 0x0a20_0000];
const BATTLE_CODE = 0x0070_0000;
/** En la pieza del combate, la función que entrega la experiencia; y lo que recibe: el equipo que lucha y la tabla. */
const DELIVER_AT = BATTLE_CODE + 0x400;
const [FIGHTERS, GAINS] = [0x0a30_0000, 0x0a30_2000];
/** Lo que pregunta la cuenta de una captura, cada pregunta con su salto indirecto; y las funciones del juego que contestan. */
const [ROLL_CODE, ROLL_LINKS, BATTLE_SIZE] = [BATTLE_CODE + 0x500, BATTLE_CODE + 0x600, 0x700];
/** En un combate entre jugadores: lo que deja sin experiencia, y de quién son los que la dan. */
const EXP_AT = { foe: BATTLE_CODE + 0x440, side: BATTLE_CODE + 0x460 };
const QUESTIONS = Object.keys(ROLL) as RollQuestion[];
const ANSWERS = 0x0042_a000;
/** Los Poderes O de la partida. */
const POWERS = 0x0a31_0000;
const DELETE = 0x0042_9200;
const FINISHED = 8;

const MON = { form: 0x1d, owner: 0x0c, pid: 0x18, exp: 0x10, move: 0x5a, level: 0xec, hp: 0xf0, maxHp: 0xf2, pp: 0x62 };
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
 * son los de Beni, un jefe: del último, a este le tocan dos. El 269 es Malva, del Alto Mando; el 553 y el 909, Sixto.
 */
const TEAMS: (TrainerTeam | null)[] = Object.assign(
  [null, team(1, [504, 10]), team(2, [504, 11], [505, 12], [506, 13]), team(3, [504, 9], [505, 9]), team(3, [504, 8], [505, 8]), team(1, [519, 10])],
  {
    573: { ...team(4, [341, 7]), moves: true },
    438: team(4, [341, 16]),
    324: team(4, [663, 48], [407, 49], [342, 52]),
    269: team(5, [668, 63], [324, 63]),
    553: team(5, [262, 50], [275, 50]),
    909: team(5, [262, 68], [275, 68]),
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
/** El PID de uno que nace al azar, y un hueco de un equipo que no está vacío del todo. */
export const RANDOM_PID = 0x1234_5678;
const DIRTY = new Uint8Array(260).fill(0xee);
/** Lo que paga cada entrenador por nivel de su último Pokémon. */
const RATE = 10;

export class FakeDuo extends FakeMap {
  now = 0;
  readonly duel: Duel;
  /** Lo que ha cobrado o pagado en cada combate, y las veces que el propio evento le ha llevado al Centro Pokémon. */
  readonly paid: number[] = [];
  wentHome = 0;
  /** Las veces que ha acabado una derrota entre consolas: el juego no sabe seguir en el mapa. */
  stranded = 0;
  /** Contra quién, cómo y por cuánto dice el combate que ha acabado cuando el juego mira quién evoluciona. */
  readonly closed: [foe: number, result: number, money: number][] = [];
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
  /** El repelente constante de la app. */
  noWild = false;
  /** El momento del día. */
  hour = 0;
  /** El azar con el que se elige el segundo salvaje. */
  random = 0;
  /** Cuántos sube la función del juego antes de dejar de hacer su trabajo. */
  raises = Infinity;

  /** La preparación del combate, dentro de su evento. */
  private readonly setupAt: number;
  constructor(mons: readonly Uint8Array[], version = XY) {
    super(version);
    const { program } = version;
    const event = EVENTS[version.programId];
    this.setupAt = EVENT_AT + program.battle.event.setup;
    this.party(mons);
    this.repelSteps(0);
    this.put(GAME_DATA + program.story.blocks.misc.memory, new Uint8Array(0x100));
    for (const [prints, places] of [
      [NET, NET_AT],
      [GAME, GAME_AT],
      [
        { make: event.make, create: event.create },
        { make: GAME_AT.trainerEvent, create: CREATE },
      ],
    ] as [Record<string, Fingerprint>, Record<string, number>][])
      for (const [name, print] of Object.entries(prints)) print.forEach(({ value }, i) => this.w32(places[name] + i * 4, value));
    // `ldr`, desde su sitio: el suyo si está en la huella.
    const load = event.create[event.table / 4]?.value ?? 0xe59f_0000;
    this.w32(CREATE + event.table, load);
    this.w32(CREATE + event.table + 8 + (load & 0xfff), CLASS);
    for (let entry = 0; entry <= 0x14; entry += 4) this.w32(CLASS + entry, ONE);
    this.w32(CLASS + EVENT_STEP, GAME_AT.eventStep);
    this.put(STACK - 0x1000, new Uint8Array(0x2000));
    this.put(EVENT_AT, new Uint8Array(0x1000));
    this.put(BUFFER, new Uint8Array(0x1000));
    Object.values(ONE_FOE).forEach(({ print }, i) => print.forEach(({ value }, j) => this.w32(BATTLE_CODE + i * 0x100 + j * 4, value)));

    for (const name of ['foe', 'side'] as const) VERSUS_EXP[name].print.forEach(({ value }, j) => this.w32(EXP_AT[name] + j * 4, value));
    DELIVER.forEach(({ value }, i) => this.w32(DELIVER_AT + i * 4, value));
    for (const at of [FIGHTERS, FIGHTERS + 0x1000, GAINS, POWERS]) this.put(at, new Uint8Array(0x1000));
    QUESTIONS.forEach((name, i) => {
      const [code, link] = [ROLL_CODE + i * 0x40, ROLL_LINKS + i * 8];
      ROLL[name].print.forEach(({ value }, j) => this.w32(code + j * 4, value));
      const site = code + ROLL[name].call * 4;
      this.w32(site, (0xeb00_0000 | ((link - site - 8) >> 2)) >>> 0);
      this.w32(link, 0xe51f_f004);
      this.w32(link + 4, ANSWERS + i * 0x10);
    });

    const { calls } = this;
    calls.set(ONE, () => 1);
    calls.set(GAME_AT.trainerEvent, ([, data]) => this.createEvent(this.r16(data + 4), this.r16(data + 6)));
    calls.set(GAME_AT.eventStep, ([event]) => this.step(event));
    calls.set(GAME_AT.heap, () => HEAP);
    calls.set(GAME_AT.reserve, ([size]) => this.reserve(size));
    calls.set(GAME_AT.reserveBytes, ([size]) => this.reserve(size));
    // Los huecos de un equipo recién hecho no están vacíos del todo: por eso hay que limpiarlos antes de mandarlos.
    calls.set(GAME_AT.newParty, ([where]) => {
      for (let i = 0; i < program.partySize; i++) this.w32(where + i * 4, this.newObject(DIRTY));
      return where;
    });
    calls.set(GAME_AT.againstWild, (r) => this.againstWild(this.raws(r[2]), this.r32(r[13])));
    calls.set(GAME_AT.fillVersus, (r) => this.againstPlayer(r[3], this.r32(r[13]), this.r32(r[13] + 4), this.r32(r[13] + 8)));
    calls.set(GAME_AT.hour, () => this.hour);
    QUESTIONS.forEach((name, i) => calls.set(ANSWERS + i * 0x10, ([where]) => (name === 'power' ? this.bytes(where + POWER_LEVEL, 1)[0] : 99)));
    calls.set(GAME_AT.newProfile, ([where]) => where);
    calls.set(GAME_AT.emptySetup, ([setup]) => this.put(setup, new Uint8Array(0x124)));
    calls.set(GAME_AT.againstTwo, (r) => this.against(r[2], r[3], this.r32(r[13] + 4)));
    calls.set(GAME_AT.clearMon, ([where]) => this.object(where, this.r32(where + 4), emptyPk6()));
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
      const [pid, owner] = [this.r32(data + NEW_MON.pid), this.r32(data + NEW_MON.owner)];
      const born = mon({ pid: pid === 0xffff_ffff ? RANDOM_PID : pid, species: this.r16(data + NEW_MON.species), level: this.r16(data + NEW_MON.level) });
      const mine = editPartyPk6(withMove(born, MOVES.born), (d) => {
        d.setUint8(MON.form, this.bytes(data + NEW_MON.form, 1)[0] << 3);
        d.setUint32(MON.owner, owner, true);
      });
      this.object(where, this.reserve(0x200), mine!);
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
      noWild: () => this.noWild,
      random: () => this.random,
    });
  }

  private readonly game = { memory: this.memory, region: 'main', version: this.version, texts: texts.es };
  private reserve(size: number): number {
    const where = this.next;
    this.next += (size + 15) & ~15;
    this.put(where, new Uint8Array(size));
    return where;
  }
  /** Un equipo del combate: los punteros, la cantidad y cada Pokémon en su objeto. */
  private fill(seat: number, mons: readonly Uint8Array[]): void {
    const party = PARTIES + seat * 0x100;
    this.w32(this.setupAt + SETUP.parties + seat * 4, party);
    for (let i = 0; i < this.version.program.partySize; i++) {
      const where = MONS + (seat * this.version.program.partySize + i) * 0x200;
      this.w32(party + i * 4, where);
      this.object(where, where + 0x10, mons[i]);
    }
    this.w32(party + this.version.program.partyCount, mons.length);
  }
  /** Un Pokémon en su objeto: a qué clase es, y dónde están sus dos trozos. */
  private object(where: number, data: number, raw?: Uint8Array): void {
    this.w32(where, this.version.pokemonClass);
    this.w32(where + 4, data);
    this.w32(where + 8, data + 0xf0);
    this.put(data, raw?.subarray(0, 232) ?? new Uint8Array(232));
    this.put(data + 0xf0, raw?.subarray(232) ?? new Uint8Array(28));
  }
  private newObject(raw: Uint8Array): number {
    const where = this.reserve(0x200);
    this.object(where, where + 0x10, raw);
    return where;
  }
  private edit(where: number, change: (data: DataView) => void): void {
    const raw = editPartyPk6(Uint8Array.from([...this.bytes(this.r32(where + 4), 232), ...this.bytes(this.r32(where + 8), 28)]), change)!;
    this.put(this.r32(where + 4), raw.subarray(0, 232));
    this.put(this.r32(where + 8), raw.subarray(232));
  }
  /** Un acompañante de la historia, en el puesto que sería del compañero. */
  companion = () => this.w32(this.setupAt + SETUP.parties + 2 * 4, PARTIES);
  /** Cómo juega cada entrenador de enfrente. */
  ai = () => [1, 3].map((seat) => this.r32(this.r32(this.setupAt + SETUP.trainers + seat * 4) + 0x0c));
  prizeTimes = () => new Float32Array(Uint32Array.of(this.r32(this.setupAt + SETUP.prizeTimes)).buffer)[0];

  private against(first: number, second: number, rule: number): void {
    this.put(this.setupAt, [1, rule]);
    this.w32(this.setupAt + SETUP.money, 500);
    this.w32(this.setupAt + SETUP.prizeTimes, 0x3f80_0000); // 1
    this.fill(0, this.raws(this.r32(this.r32(this.r32(this.version.gamePointer) + this.version.program.running) + this.version.program.party)));
    [first, second].forEach((id, i) => {
      const [seat, trainer] = [1 + i * 2, TRAINERS + i * 0x100];
      this.w32(this.setupAt + SETUP.trainers + seat * 4, id ? trainer : 0);
      if (!id) return;
      this.w32(trainer + 0x08, id);
      this.w32(trainer + 0x0c, 7);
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
  /** El combate contra esos salvajes, que van todos en el mismo equipo. */
  private againstWild(mons: readonly Uint8Array[], rule: number): void {
    this.put(this.setupAt, new Uint8Array(0x124));
    this.put(this.setupAt, [0, rule]);
    this.w32(this.setupAt + SETUP.prizeTimes, 0x3f80_0000); // 1
    this.w32(this.setupAt + SETUP.powers, POWERS);
    this.fill(0, this.raws(this.r32(this.r32(this.r32(this.version.gamePointer) + this.version.program.running) + this.version.program.party)));
    this.fill(1, mons);
    for (let i = mons.length; i < this.version.program.partySize; i++) this.put(this.r32(this.r32(PARTIES + 0x100 + i * 4) + 4), DIRTY.subarray(0, 232));
  }
  /** El combate entre dos consolas: el equipo del otro llega por la conexión. */
  private againstPlayer(rule: number, net: number, kind: number, seat: number): void {
    this.put(this.setupAt, [3, rule]);
    this.w32(this.setupAt + SETUP.net, net);
    this.put(this.setupAt + SETUP.linked, [kind, 0, seat]);
    this.fill(0, this.raws(this.r32(this.r32(this.r32(this.version.gamePointer) + this.version.program.running) + this.version.program.party)));
    this.fill(1, []);
  }
  /** Vuelve a la pantalla de título. */
  title = () => this.w32(this.r32(this.version.gamePointer) + this.version.program.running, 0);
  money(value?: number): number {
    const where = GAME_DATA + this.version.program.story.blocks.misc.memory + this.version.program.story.money;
    if (value !== undefined) this.w32(where, value);
    return this.r32(where);
  }
  versusExp = (name: 'foe' | 'side') => this.r32(EXP_AT[name] + VERSUS_EXP[name].at);

  private newEvent(): number {
    this.put(EVENT_AT, new Uint8Array(0x1000));
    this.w32(EVENT_AT, CLASS);
    this.result = null;
    this.scripted = 0;
    this.startEvent(EVENT_AT);
    return EVENT_AT;
  }
  private createEvent(first: number, second: number): number {
    this.newEvent();
    this.against(first, second, second && second !== first ? 1 : 0);
    return EVENT_AT;
  }

  /** Salen esos salvajes. `fixed`: los pone un guion. */
  encounter(mons: readonly Uint8Array[], { rule = mons.length > 1 ? 4 : 0, marks = 0, fixed = false, sure = 0, power = 0 } = {}): void {
    this.newEvent();
    this.againstWild(mons, rule);
    this.w32(EVENT_AT + this.version.program.battle.event.wilds, fixed ? 0 : PARTIES + 0x100);
    this.put(
      this.setupAt + SETUP.situation,
      Array.from({ length: SETUP.net - SETUP.situation }, (_, i) => i + 1),
    );
    this.w32(this.setupAt + SETUP.marks, marks);
    this.put(this.setupAt + SETUP.sure, [sure]);
    this.put(POWERS + POWER_LEVEL, [power]);
  }
  /** Tiene ya esas especies. */
  owns(...species: number[]): void {
    const { at, size, magic, caught, stride } = this.version.program.dex;
    this.put(GAME_DATA + at, new Uint8Array(size));
    this.w32(GAME_DATA + at, magic);
    for (const n of species) {
      const [byte, bit] = [(n - 1) >> 3, 1 << ((n - 1) & 7)];
      for (const list of [caught, caught + stride]) this.put(GAME_DATA + at + list + byte, [this.bytes(GAME_DATA + at + list + byte, 1)[0] | bit]);
    }
  }
  /** Lo que el juego se contesta en la cuenta de una captura de esa especie. */
  roll(species: number): Record<RollQuestion, number> {
    const ask = (i: number) => {
      const r = new Uint32Array(16);
      r.set([POWERS, species]);
      r[13] = STACK;
      runArm({ r, load32: this.r32, store32: this.w32, calls: this.calls }, ROLL_LINKS + i * 8, { maxSteps: 100 });
      return r[0];
    };
    return Object.fromEntries(QUESTIONS.map((name, i) => [name, ask(i)])) as Record<RollQuestion, number>;
  }
  /** El juego manda ver cómo lanza una Ball el de ese puesto. */
  throwBall(seat: 0 | 2): void {
    const turn = [8, 0, 0x20, 0, 0x69, 0, 0x22, 0, 0, 0, seat, 0, 0, 0, 4, 0xff, 0xff, 0, 0, 0, 0x4f, 0, 0x8c, 0x21];
    this.put(BUFFER, turn);
    this.net('sendTo', [0, BUFFER, turn.length, 7], [1]);
  }

  /** Un entrenador, o dos, retan al jugador. `script`: lo abre un guion, que sigue después. */
  challenge(first: number, second = 0, { rule = second ? 1 : 0, canLose = 0, marks = 0, foe = 1, script = 0, sky = 0 } = {}): void {
    this.createEvent(first, second);
    this.put(
      this.setupAt + SETUP.scene,
      Array.from({ length: 24 }, (_, i) => i + 1),
    );
    this.put(this.setupAt, [foe, rule]);
    this.w32(this.setupAt + SETUP.marks, marks);
    this.put(this.setupAt + SETUP.sky, [sky]);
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
      this.w32(0x006a_5304, BATTLE_SIZE);
      this.w32(event + 0x300, 0);
      return go(1);
    }
    if (step === 1) {
      if (this.bytes(this.setupAt + SETUP.linked, 1)[0]) this.talk(event + 0x300);
      if (this.result === null) return 0;
      this.put(this.setupAt + SETUP.result, [this.result, this.caughtSlot]);
      if (this.result === 0) this.w32(this.setupAt + SETUP.money, -80);
      return go(EVENT.end);
    }
    const foe = this.bytes(this.setupAt, 1)[0];
    if (step === EVENT.end) {
      this.closed.push([foe, this.bytes(this.setupAt + SETUP.result, 1)[0], this.r32(this.setupAt + SETUP.money)]);
      if (foe === 3) return go(5);
      this.paid.push(this.r32(this.setupAt + SETUP.money) | 0);
      return go(5);
    }
    if (step === 5) {
      const [result, slot] = this.bytes(this.setupAt + SETUP.result, 2);
      if (foe === 3 && (result === 0 || result === 2)) this.stranded++;
      if (result === 0 && this.bytes(event + EVENT.goesHome, 1)[0]) this.wentHome++;
      // Lo capturado es uno del equipo salvaje.
      const caught = result === 5 ? [pokemon(this.game, this.r32(this.setupAt + SETUP.parties + 4) + slot * 4)!] : [];
      if (foe !== 3) this.party([...this.raws(PARTIES), ...caught].slice(0, this.version.program.partySize));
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
      this.put(fighter + 0x19, [(seat === 1 ? 12 : seat * 3) + slot]); // de seis en seis: los del compañero, desde el 6; los de enfrente, desde el 12
      this.w32(GAINS + i * 20, exp);
      evs.forEach((n, k) => this.w16(GAINS + i * 20 + 4 + k * 2, n));
    });
    this.put(FIGHTERS + this.version.program.partyCount, [gains.length]);
    const r = new Uint32Array(16);
    r.set([0, FIGHTERS, GAINS]);
    r[13] = STACK;
    runArm({ r, load32: this.r32, store32: this.w32, calls: this.calls }, DELIVER_AT, { maxSteps: 4000 });
    return r[0];
  }

  /** El combate acaba así, y su equipo, así. Con salvajes: 3, se ha huido; 5, se ha capturado el `caught` del equipo salvaje. */
  endBattle(result: 0 | 1 | 2 | 3 | 4 | 5, mons?: readonly Uint8Array[], caught = 0): void {
    if (mons) this.fill(0, mons);
    this.result = result;
    this.caughtSlot = result === 5 ? caught : 6;
  }
  private caughtSlot = 6;

  private raws = (party: number): Uint8Array[] =>
    Array.from({ length: this.r32(party + this.version.program.partyCount) }, (_, i) => pokemon(this.game, party + i * 4)!);
  private read = (party: number): PartyMon[] => this.raws(party).map((raw) => decodePartyPk6(raw)!);
  /** Los seis huecos de un puesto, vacíos incluidos. */
  slots(seat: number): Uint8Array[] {
    const party = this.r32(this.setupAt + SETUP.parties + seat * 4);
    return Array.from({ length: this.version.program.partySize }, (_, i) => pokemon(this.game, party + i * 4)!);
  }
  /** El equipo de un puesto del combate, y el de la partida. */
  side = (seat: number) => this.read(this.r32(this.setupAt + SETUP.parties + seat * 4));
  team = () => this.read(this.r32(this.r32(this.r32(this.version.gamePointer) + this.version.program.running) + this.version.program.party));
  setup = (offset: number) => this.r32(this.setupAt + offset);
  setupByte = (offset: number) => this.bytes(this.setupAt + offset, 1)[0];
  box = (field: Field) => this.r32(boxAt(field));
  setBox = (field: Field, value: number) => this.w32(boxAt(field), value);
  battleWord = (piece: keyof typeof ONE_FOE) => this.r32(BATTLE_CODE + Object.keys(ONE_FOE).indexOf(piece) * 0x100 + ONE_FOE[piece].at);
  /** Otra versión de la pieza del combate. */
  otherBattle = () => this.put(BATTLE_CODE, new Uint8Array(BATTLE_SIZE));
  /** Una en la que la cuenta de una captura es otra. */
  otherRoll = () => this.put(ROLL_CODE, new Uint8Array(ROLL_LINKS - ROLL_CODE));
  repelSteps = (steps: number) => this.put(GAME_DATA + this.version.program.repel, [steps]);
  /** Las funciones de la conexión son las del juego. */
  clean = () => NET_FUNCTIONS.every((name) => NET[name].every(({ value }, i) => this.r32(NET_AT[name] + i * 4) === value));

  frame(received: readonly DuoPacket[] = []): DuoPacket[] {
    this.now += 33;
    this.tick();
    return this.duel.exchange(received);
  }
  /** Un fotograma de un reto: la app pregunta a las dos capacidades. */
  versus(received: readonly DuoPacket[] = []): DuoPacket[] {
    return [...this.frame(), ...this.duel.player.exchange(received)];
  }
}
