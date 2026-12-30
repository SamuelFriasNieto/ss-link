// Un HeartGold/SoulSilver (o un Platino, con sus datos) de mentira para los tests de los combates en pareja: la memoria, con el código que buscan las
// huellas, y las funciones del juego a las que llama nuestro código, hechas aquí en pequeño. Cada `frame` ejecuta lo que
// el juego ejecutaría en un fotograma: nuestra tarea, con el intérprete de Thumb.
import { type Memory, type MemoryPart, type MemoryPiece, MemoryView } from '@ss-link/core';
import { encodePartyPk4, encodeText4, type PartyMon } from '@ss-link/family-pokemon';
import { partyMon } from '@ss-link/family-pokemon/testing';
import type { DuelDeps } from '../duo-battle/duel';
import { type BattleFunction, type WildFunction } from '../duo-battle/functions';
import type { Yield } from '../duo-battle/gains';
import { ENCOUNTER, PARTY, TASK, TRAINER_SIZE } from '../duo-battle/program';
import { duoTables } from '../duo-battle/tables';
import type { TrainerTeam } from '../duo-battle/trainers';
import { type DuoProgram, game as hgss } from '../game';
import type { Field } from '../overworld/field';
import type { GameCaller } from '@ss-link/system-nds';
import { FAKE_POINTERS, fakeBagOverlay, fakeBattleOverlay, fakeLayout, writeFakeCode, wildTaskAt, writeFakeWildCode } from './fake-code';
import { wildOf } from '../wild/wild-encounters';
import { runThumb } from '@ss-link/system-nds/testing';
import { texts } from '../texts';

const MAIN = { name: 'main', base: 0x02000000, size: 0x400000 };
const STACK = 0x023ff000;
export const ADDR = {
  fieldPointer: 0x021d4198,
  field: 0x022a0000,
  playerTask: 0x022a0100,
  save: 0x022b0000,
  party: 0x022b00a0,
  profile: 0x022b0074,
  setup: 0x022c0000,
  task: 0x022c1000,
  encounter: 0x022c1100,
  parties: [0x022c2000, 0x022c3000, 0x022c4000, 0x022c5000],
  profiles: [0x022c6000, 0x022c6100, 0x022c6200, 0x022c6300],
  /** Lo que reserva el juego cuando se le pide. */
  heap: 0x022d0000,
};
export const ROQUE = 51;
/** La entrada y la música que el juego elige para el combate de Roque (la de un líder de gimnasio). */
export const INTRO = { transition: 9, music: 0x45c };
/** Las funciones de los salvajes en pareja, detrás de las otras. */
export const WILD_AT: Record<WildFunction, number> = { wildTask: 0x02060000, walkEncounter: 0x02060400, createMon: 0x02060800, roamers: 0x02060c00 };
/** Los datos de los errantes de la partida, donde van los pasos que le quedan al Repelente (`+0x65`; en Platino, `+0x14F`). */
export const ROAMERS = 0x022ba000;
/** Los datos del mapa en marcha (`MapEvents`), con su tabla de encuentros. */
export const EVENTS = 0x022a4000;
export const ENCOUNTER_TABLE = EVENTS + 0x920;
/** Las funciones del código fijo con las que cada juego mete lo capturado en su partida (las del trozo 12 de mentira). */
export const KEEP_AT = {
  partyAdd: 0x02074524,
  findBox: 0x02073d54,
  placeInBox: 0x02073bfc,
  memo: 0x020720fc,
  caughtFlag: 0x0202a434,
  seenFlag: 0x0202a36c,
  pokedexGet: FAKE_POINTERS.pokedexGet,
} as const;
export const POKEDEX = 0x022b8000;
export const STORAGE = 0x022b9000;

/** Un Pokémon de verdad, cifrado como en el juego. */
export const mon = (pid: number, over: Partial<PartyMon> = {}) =>
  encodePartyPk4(partyMon({ pid, species: 152, nickname: `M${pid}`, level: 13, hp: 30, maxHp: 30, ...over }));

export class FakeDuelGame {
  readonly ram = new Uint8Array(MAIN.size);
  readonly dv = new DataView(this.ram.buffer);
  readonly fn = fakeLayout();
  /** Las funciones del juego que se han llamado, por su nombre. */
  readonly log: string[] = [];
  /** Lo que devuelven, si no es lo de siempre (0 es que fallan). */
  readonly returns = new Map<BattleFunction, number>();
  /** Algo que pasa cuando se llama a una. */
  readonly hooks = new Map<BattleFunction, (args: Uint32Array) => void>();
  field: Partial<Field> | null = { at: ADDR.field, busy: false, playerTask: ADDR.playerTask };
  tick: number | null = null;
  saveGone = false;
  checkpoints = 0;
  /** Cuántas veces se ha cambiado código ya ejecutado. */
  codeWrites = 0;
  private nextHeap = ADDR.heap;

  /** Qué forma tiene su código: 0, la de HG/SS; 1, la de Platino; 2, la de Diamante. */
  private readonly form: number;

  constructor(readonly program: DuoProgram = hgss) {
    this.form = program === hgss ? 0 : program.setupLink ? 1 : 2;
    writeFakeCode(
      this.fn,
      (a, v) => this.dv.setUint16(a - MAIN.base, v, true),
      (a, v) => this.w(a, v),
      [],
      this.form,
    );
    writeFakeWildCode(
      WILD_AT,
      (a, v) => this.dv.setUint16(a - MAIN.base, v, true),
      (a, v) => this.w(a, v),
      { form: this.form, part: program.repel?.part },
    );
    this.w(ADDR.field + 0x14, EVENTS);
    this.w(0x023ffda0, 0x023c00f8);
    this.w(0x023ffdc4, 0x023e0000);
    this.w(ADDR.fieldPointer, ADDR.field);
    this.setParty(
      ADDR.party,
      [1, 2, 3, 4, 5, 6].map((pid) => mon(pid)),
    );
    this.ram.set(new Uint8Array(encodeText4('LIRA').buffer), ADDR.profile - MAIN.base);
    this.w(ADDR.profile + 20, 1000); // dinero
  }

  r = (a: number) => this.dv.getUint32(a - MAIN.base, true);
  w = (a: number, ...values: number[]) => values.forEach((v, i) => this.dv.setUint32(a - MAIN.base + i * 4, v >>> 0, true));
  bytes = (a: number, n: number) => this.ram.slice(a - MAIN.base, a - MAIN.base + n);
  put = (a: number, bytes: ArrayLike<number>) => this.ram.set(bytes, a - MAIN.base);

  setParty(at: number, mons: Uint8Array[]): void {
    this.put(at, new Uint8Array(PARTY.mons + PARTY.max * PARTY.mon));
    this.w(at, PARTY.max, mons.length);
    mons.forEach((m, i) => this.put(at + PARTY.mons + i * PARTY.mon, m));
  }
  /** Los PID de un equipo. */
  pids = (at: number) => Array.from({ length: this.r(at + PARTY.count) }, (_, i) => this.r(at + PARTY.mons + i * PARTY.mon));

  readonly memory: Memory = {
    regions: () => [MAIN],
    read: (region: string, part?: MemoryPart) => {
      if (region !== 'main') return null;
      if (!part) return new MemoryView(MAIN, this.ram.slice());
      const off = part.address - MAIN.base;
      return off < 0 || off + part.length > MAIN.size
        ? null
        : new MemoryView({ name: 'main', base: part.address, size: part.length }, this.ram.slice(off, off + part.length));
    },
    write: (region: string, address: number, bytes: Uint8Array) => region === 'main' && (this.put(address, bytes), true),
    writeCode: (region: string, pieces: readonly MemoryPiece[]) => (
      this.codeWrites++,
      pieces.every(({ address, bytes }) => this.memory.write(region, address, bytes))
    ),
    checkpoint: () => {
      this.checkpoints++;
      const then = this.ram.slice();
      return { back: () => (this.ram.set(then), true) };
    },
  };

  deps(now: () => number): DuelDeps {
    const yields = new Map<number, Yield>([[152, { exp: 64, evs: { hp: 0, atk: 0, def: 1, spe: 0, spa: 0, spd: 0 } }]]);
    const teams: TrainerTeam[] = Array.from({ length: 100 }, () => ({ trainerClass: 2, mons: [{ species: 16, level: 4 }] }));
    teams[20] = {
      trainerClass: 1,
      mons: [
        { species: 19, level: 12 },
        { species: 16, level: 13 },
      ],
    };
    teams[712] = {
      trainerClass: 1,
      mons: [
        { species: 396, level: 50 },
        { species: 163, level: 50 },
      ],
    };
    return {
      program: this.program,
      tables: duoTables(this.program)!,
      texts: texts.es,
      memory: this.memory,
      region: 'main',
      watch: {
        read: () => (this.field ? (this.field as Field) : null),
        code: () => ({ create: 0, remove: 0, fieldPointer: ADDR.fieldPointer, follower: null }),
        unknown: () => false,
      },
      caller: {
        running: () => false,
        start: (_task: number, call: { func: number; args: number[] }) => {
          if (call.func === this.fn.startTask) this.tick = call.args[0];
          return true;
        },
      } as unknown as GameCaller,
      save: () => (this.saveGone ? null : { party: ADDR.party, profile: ADDR.profile }),
      yields: async () => yields,
      previous: async () => new Map(),
      teams: async () => teams,
      battleCode: async () => fakeBattleOverlay({ form: this.form }),
      bagCode: async () => fakeBagOverlay(),
      slots: wildOf(this.program, {
        texts: texts.es,
        memory: this.memory,
        region: 'main',
        rom: undefined,
        field: () => null,
        block: () => null,
        hour: () => 12,
      })?.slots,
      now,
    };
  }

  /** Un entrenador reta al jugador: el juego prepara el combate y lo pasa por la tarea de los combates de la historia. */
  challenge(foes: Uint8Array[], trainerClass = 2, more?: (setup: number) => void): void {
    const s = ADDR.setup;
    this.put(s, new Uint8Array(this.program.setupSize));
    this.w(s + this.program.setup.type, 1);
    this.w(s + this.program.setup.parties, ...ADDR.parties);
    this.w(s + this.program.setup.profiles, ...ADDR.profiles);
    this.w(s + this.program.setup.trainerIds + 4, ROQUE);
    this.w(s + this.program.setup.scene, 7, 2); // el escenario: el fondo y el suelo
    this.put(s + this.program.setup.trainers + TRAINER_SIZE + 1, [trainerClass]);
    this.put(s + this.program.setup.trainers + TRAINER_SIZE + 0x14, new Uint8Array(encodeText4('Roque').buffer));
    this.setParty(
      ADDR.parties[0],
      [1, 2, 3, 4, 5, 6].map((pid) => mon(pid)),
    );
    this.setParty(ADDR.parties[1], foes);
    this.setParty(ADDR.parties[2], []);
    this.setParty(ADDR.parties[3], []);
    more?.(s);
    // El encuentro, con la entrada y la música que el juego ha elegido para este entrenador.
    this.w(ADDR.encounter + 4, INTRO.transition, INTRO.music);
    this.w(ADDR.encounter + ENCOUNTER.setup, s);
    // La tarea de los combates de la historia es la que diga `callEncounter`: la nuestra, una vez puesto el código.
    this.w(ADDR.task + TASK.func, this.r(((this.fn.callEncounter + 18 + 4) & ~3) + 8));
    this.w(ADDR.task + TASK.state, 0, ADDR.encounter);
    this.w(ADDR.field + 0x10, ADDR.task);
    this.field = { ...this.field, busy: true };
    this.runTask(0);
  }

  /**
   * Sale un salvaje andando: el juego lo prepara (tipo 0, un solo Pokémon) y lo pasa por la tarea de los encuentros de
   * andar, que guarda su paso en su entorno, junto a la entrada y la música.
   */
  wildEncounter(first: Uint8Array, type = 0): void {
    const s = ADDR.setup;
    this.put(s, new Uint8Array(this.program.setupSize));
    this.w(s + this.program.setup.type, type);
    this.w(s + this.program.setup.parties, ...ADDR.parties);
    this.w(s + this.program.setup.profiles, ...ADDR.profiles);
    this.w(s + this.program.setup.scene, 3, 1);
    this.w(s + 0x114, STORAGE); // las cajas del PC de la partida
    this.setParty(
      ADDR.parties[0],
      [1, 2, 3, 4, 5, 6].map((pid) => mon(pid)),
    );
    this.setParty(ADDR.parties[1], [first]);
    this.setParty(ADDR.parties[2], []);
    this.setParty(ADDR.parties[3], []);
    this.w(ADDR.encounter, 0, 5, 6, 0, s);
    this.w(ADDR.task + TASK.func, this.r(wildTaskAt(WILD_AT.walkEncounter, this.form)), 0, ADDR.encounter);
    this.w(ADDR.field + 0x10, ADDR.task);
    this.field = { ...this.field, busy: true };
    this.runWild(0);
  }

  /** El juego ejecuta la tarea del salvaje, con su paso en el entorno. */
  runWild(state: number): number {
    this.w(ADDR.encounter, state);
    return this.run(this.r(ADDR.task + TASK.func) || 0, ADDR.task);
  }

  /** El juego ejecuta la tarea del combate, en el paso `state`. Devuelve lo que devuelve. */
  runTask(state: number): number {
    this.w(ADDR.task + TASK.state, state);
    return this.run(this.r(ADDR.task + TASK.func) || 0, ADDR.task);
  }

  /** Un fotograma: el juego ejecuta nuestra tarea, si la tiene. */
  frame(): void {
    if (this.tick) this.run(this.tick, 0x0230000, 0);
  }

  run(func: number, ...args: number[]): number {
    const r = new Uint32Array(16);
    args.forEach((v, i) => (r[i] = v));
    [r[4], r[5], r[6], r[7], r[13]] = [41, 51, 61, 71, STACK];
    const calls = new Map<number, (r: Uint32Array) => number | void>();
    for (const [name, at] of [...Object.entries(this.fn), ...Object.entries(WILD_AT)] as [BattleFunction | WildFunction, number][])
      calls.set(at, (a) => this.game(name, a));
    for (const [name, at] of Object.entries(KEEP_AT) as [keyof typeof KEEP_AT, number][]) calls.set(at, (a) => this.keep(name, a));
    runThumb({ r, load16: (a) => this.dv.getUint16(a - MAIN.base, true), load32: this.r, store32: (a, v) => this.w(a, v), calls }, func, 50_000);
    return r[0];
  }

  /** En qué caja hay sitio (`PCStorage_FindFirstBoxWithEmptySlot`). */
  freeBox = 0;

  private keep(name: keyof typeof KEEP_AT, a: Uint32Array): number {
    // De cada una, el PID del Pokémon que recibe.
    const mon = { partyAdd: 1, placeInBox: 2, memo: 0, caughtFlag: 1, seenFlag: 1 }[name as string];
    this.log.push(mon === undefined ? name : `${name} ${this.r(a[mon])}`);
    switch (name) {
      case 'pokedexGet':
        return POKEDEX;
      case 'partyAdd': {
        const count = this.r(a[0] + PARTY.count);
        if (count >= PARTY.max) return 0;
        this.put(a[0] + PARTY.mons + count * PARTY.mon, this.bytes(a[1], PARTY.mon));
        this.w(a[0] + PARTY.count, count + 1);
        return 1;
      }
      case 'findBox':
        return this.freeBox;
      default:
        return 0;
    }
  }

  /** Lo que hace cada función del juego, lo justo. */
  private game(name: BattleFunction | WildFunction, a: Uint32Array): number {
    this.log.push(name);
    if (name === 'createMon') {
      this.log.push(`createMon ${a[1]} ${a[2]}`);
      this.put(a[0], mon(200, { species: a[1], level: a[2] }));
      return 0;
    }
    if (name === 'newEncounter') this.log.push(`newEncounter ${a[1]} ${a[2]}`);
    if (name === 'wildTask' || name === 'walkEncounter') return 0;
    if (name === 'roamers') return ROAMERS;
    this.hooks.get(name)?.(a);
    if (this.returns.has(name)) return this.returns.get(name)!;
    const alloc = (size: number) => ((this.nextHeap += size + 0x100), this.nextHeap - size - 0x100);
    switch (name) {
      case 'encounterTask':
        return 0;
      case 'createTrainerMon':
        this.put(a[0], mon(99, { species: a[1], level: a[2] }));
        return 0;
      case 'levelExp':
        return a[1] ** 3;
      case 'packetSize':
        return 0xffff;
      case 'copyParty':
        this.put(a[1], this.bytes(a[0], PARTY.mons + PARTY.max * PARTY.mon));
        return 0;
      case 'syncInit':
        return 0;
      case 'newSetup': {
        const s = alloc(this.program.setupSize);
        this.w(s + this.program.setup.type, a[1]);
        this.w(s + this.program.setup.profiles, ...[0, 1, 2, 3].map(() => alloc(0x20)));
        const parties = [0, 1, 2, 3].map(() => alloc(PARTY.mons + PARTY.max * PARTY.mon));
        this.w(s + this.program.setup.parties, ...parties);
        return s;
      }
      case 'fillLinkSetup': {
        const slots = [...this.bytes(a[2], 6)].filter((x) => x > 0);
        if (!slots.length) for (let i = 1; i <= this.r(ADDR.party + PARTY.count); i++) slots.push(i);
        this.setParty(
          this.r(a[0] + this.program.setup.parties),
          slots.map((x) => this.bytes(ADDR.party + PARTY.mons + (x - 1) * PARTY.mon, PARTY.mon)),
        );
        return 0;
      }
      case 'loadTrainers':
        this.setParty(this.r(a[0] + this.program.setup.parties + 4), [mon(90, { species: 19, level: 4 })]);
        this.setParty(this.r(a[0] + this.program.setup.parties + 12), [mon(91, { species: 16, level: 4 })]);
        return 0;
      case 'newEncounter':
      case 'createFieldTask':
      case 'createHeap':
        return alloc(0x20);
      default:
        return 0;
    }
  }
}
