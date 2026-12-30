// Un juego de mentira para los combates en pareja: contesta a lo que `Duel` le pide que ejecute y mueve su evento como el juego.
import type { MemoryPiece } from '@ss-link/core';
import { decodePartyPk5, editPartyPk5, encodePartyPk5, MON_AT, PK5_PARTY_SIZE, type PartyMon, type TrainerTeam } from '@ss-link/family-pokemon';
import { partyMon } from '@ss-link/family-pokemon/testing';
import { blockAt, Duel } from '../duo-battle/duel';
import { boxAt, type Field, PHASE } from '../duo-battle/program';
import { program } from '../game';
import type { Field as MapField } from '../overworld/field';
import { DUO_CODE as C } from './fake-duo';
import { FakeMemory } from './fake-memory';
import { wildTable } from './wild-table';
import { texts } from '../texts';

const GAME_POINTER = 0x02146208;
const GAME = 0x02250000;
const DATA = 0x02251000;
const SAVE = 0x0221bb6c;
const EVENT = 0x02260000;
const EVENT_DATA = 0x02260100;
const SETUP = 0x02260200;
const PARTIES = [0, 1, 2, 3].map((i) => 0x02261000 + i * 0x600);
const TRAINERS = [0, 1, 2, 3].map((i) => 0x02263000 + i * 0x100);
/** La pantalla en marcha y el módulo del combate. */
const [SCREEN, MODULE] = [0x02264000, 0x02265000];
const EXP_DATA = 0x023d0000;
export const BAG = 0x0221c000;
const MONEY = SAVE + program.save.money;

export const mon = (pid: number, level: number, more: Partial<PartyMon> = {}): PartyMon =>
  partyMon({ generation: 5, pid, species: 498, level, nickname: `M${pid}`, hp: 20, maxHp: 50, ...more });
export const team = (trainerClass: number, ...levels: number[]): TrainerTeam => ({
  trainerClass,
  moves: false,
  mons: levels.map((level, i) => ({ species: 504 + i, level, form: 0 })),
});
/** Los entrenadores que hay: el 1, con uno; el 2, con tres; el 3 y el 4, con dos; el 5, de la clase del 1, para prestar; y dos combates de N, que es un jefe. */
export const TEAMS: (TrainerTeam | null)[] = [
  null,
  team(1, 10),
  team(2, 11, 12, 13),
  team(3, 9, 9),
  team(3, 8, 8),
  { trainerClass: 1, moves: false, mons: [{ species: 519, level: 10, form: 0 }] },
];
TEAMS[64] = { trainerClass: 6, moves: true, mons: [{ species: 509, level: 7, form: 0 }] };
/** Anís, la de siempre y la de la revancha. */
TEAMS[228] = team(5, 48, 48);
TEAMS[563] = team(5, 71, 71);
TEAMS[65] = { trainerClass: 6, moves: false, mons: [519, 535, 643].map((species) => ({ species, level: 13, form: 0 })) };
/** Los que evolucionan de otro. */
const PREVIOUS = new Map([[535, { species: 534, level: 12 }]]);

export class DuoGame {
  readonly fake = new FakeMemory();
  readonly duel: Duel;
  now = 0;
  busy = false;
  /** Tras el combate, el guion de la escena sigue. */
  talks = false;
  /** Al perder, su evento se convierte en otro. */
  whitesOut = false;
  /** El premio que calcula al cargar el combate, y el que tiene ahora. */
  basePrize = 500;
  prize = () => this.fake.u32(MODULE + 0x430);
  /** Una función que no acaba nunca. */
  stuck = 0;
  /** Lo que se ha pedido al juego, por su función. */
  readonly calls: { func: number; args: number[] }[] = [];
  readonly pairs: boolean[] = [];
  /** Un repelente constante. */
  noWild = false;
  /** Los eventos que han acabado sin combate. */
  dropped = 0;
  /** Lo que aprende un Pokémon a un nivel y no le cabe. */
  learns: Record<number, number> = {};
  private shown = new Set<string>();

  constructor(
    party: PartyMon[],
    readonly mine = { share: 0, cap: 0 },
    teams: readonly (TrainerTeam | null)[] = TEAMS,
  ) {
    const { fake } = this;
    fake.w32(program.map.freeFrom, 0x023c0100);
    fake.w32(program.map.freeTo, 0x023e0000);
    fake.w32(GAME_POINTER, GAME);
    fake.w32(GAME + program.data, DATA);
    fake.w32(C.event.at, C.event.func);
    fake.w32(C.wild.at, C.wild.func);
    const table = wildTable({
      grass: [
        [504, 5, 7],
        [506, 5, 8],
      ],
    });
    table[7] |= 0x80;
    fake.put(DATA + program.wildTable, table);
    this.party(SAVE + program.save.party, party);
    let id = 0;
    // El punto de retorno: la memoria entera.
    fake.memory.checkpoint = () => {
      const [ram, mark] = [fake.ram.slice(), ++id];
      return { id: mark, back: () => (fake.ram.set(ram), (this.busy = false), true) };
    };
    const field = { game: GAME, at: 0x02270000 } as MapField;
    this.duel = new Duel({
      texts: texts.es,
      memory: fake.memory,
      region: 'main',
      gamePointer: GAME_POINTER,
      save: () => SAVE,
      badges: () => 1,
      now: () => this.now,
      noWild: () => this.noWild,
      random: () => 0.3,
      field: () => ({ ...field, busy: this.busy }),
      code: async () => ({ code: C, original: (p: MemoryPiece) => ({ address: p.address, bytes: new Uint8Array(p.bytes.length) }) }),
      previous: async () => PREVIOUS,
      teams: async () => teams,
      names: async () => Array.from(teams, (_, i) => `T${i}`),
      exp: { inPair: (hook) => void this.pairs.push(hook !== null), mine: () => this.mine, dataAt: () => EXP_DATA, missing: () => false },
    });
  }

  party(at: number, mons: PartyMon[]): void {
    this.fake.w32(at, 6);
    this.fake.w32(at + 4, mons.length);
    mons.forEach((m, i) =>
      this.fake.put(
        at + 8 + i * PK5_PARTY_SIZE,
        editPartyPk5(encodePartyPk5(m), (d) => d.setUint32(MON_AT.exp, m.level ** 3, true))!,
      ),
    );
  }
  mons = (at: number) => Array.from({ length: this.fake.u32(at + 4) }, (_, i) => decodePartyPk5(this.fake.bytes(at + 8 + i * PK5_PARTY_SIZE, PK5_PARTY_SIZE))!);
  /** El equipo de un lado del combate: 0, el jugador; 1 y 3, los rivales. */
  side = (i: number) => this.mons(this.fake.u32(SETUP + 0x24 + i * 4));
  readonly savedAt = SAVE + program.save.party;
  money = (value?: number) => (value === undefined ? this.fake.u32(MONEY) : (this.fake.w32(MONEY, value), value));
  saved = () => this.mons(SAVE + program.save.party);
  setup = (at: number) => this.fake.u32(SETUP + at);
  box = (name: Field) => this.fake.u32(this.base + boxAt(name));
  set = (name: Field, value: number) => this.fake.w32(this.base + boxAt(name), value);
  get base() {
    return blockAt(this.fake.u32)!;
  }

  private foes(i: number, trainer: number): void {
    const { fake } = this;
    fake.w32(SETUP + 0x24 + i * 4, PARTIES[i]);
    fake.w32(SETUP + 0x48 + i * 4, trainer ? TRAINERS[i] : 0);
    fake.w32(TRAINERS[i], trainer);
    fake.w32(TRAINERS[i] + 8, 7); // cómo juega, según su ficha
    this.party(
      PARTIES[i],
      (TEAMS[trainer]?.mons ?? []).map((m, slot) => mon(100 * trainer + slot, m.level, { species: m.species })),
    );
  }
  private prepare(first: number, second: number): void {
    this.fake.w32(EVENT + 0x0c, EVENT_DATA);
    this.fake.w32(EVENT_DATA + 8, SETUP);
    this.foes(1, first);
    this.foes(3, second);
  }

  /** Dónde está la partida, con esas marcas y variables. */
  at(map: number, flags: number[] = [], variables: Record<number, number> = {}): void {
    this.fake.w32(GAME + program.location, map);
    for (const id of flags) {
      const byte = SAVE + program.save.flags + (id >> 3);
      this.fake.put(byte, [this.fake.bytes(byte, 1)[0] | (1 << (id & 7))]);
    }
    for (const [id, value] of Object.entries(variables)) this.fake.put(SAVE + program.story.vars.at + 2 * (Number(id) - program.story.vars.first), [value, 0]);
  }

  /** Un entrenador, o dos, retan al jugador: el código retiene el combate. */
  challenge(first: number, second = 0, rule = 0): void {
    this.prepare(first, second);
    this.fake.w32(SETUP + 4, rule);
    this.fake.put(
      SETUP + 8,
      Array.from({ length: 20 }, (_, i) => i + 1),
    );
    this.fake.w32(EVENT_DATA + 0x14, 1);
    this.set('event', EVENT);
    this.set('data', EVENT_DATA);
    this.set('setup', SETUP);
    this.set('phase', PHASE.held);
    this.start();
  }
  /** Sale un salvaje, y el código retiene el combate. */
  encounter(species: number, level: number, { rule = 0, scripted = 0 } = {}): void {
    const { fake } = this;
    fake.w32(EVENT + 0x0c, EVENT_DATA);
    [GAME, SETUP, scripted, 3].forEach((v, i) => fake.w32(EVENT_DATA + i * 4, v));
    fake.w32(SETUP + 4, rule);
    fake.put(
      SETUP + 8,
      Array.from({ length: 20 }, (_, i) => i + 1),
    );
    this.wilds(1, mon(900, level, { species }));
    this.set('event', EVENT);
    this.set('data', EVENT_DATA);
    this.set('setup', SETUP);
    this.set('wild', 1);
    this.set('phase', PHASE.held);
    this.start(C.wild.at);
  }
  private wilds(i: number, ...mons: PartyMon[]): void {
    this.fake.w32(SETUP + 0x24 + i * 4, PARTIES[i]);
    this.party(PARTIES[i], mons);
  }
  /** Lanza una Ball: el código lo apunta. */
  throws = (thrower: 0 | 2, item = 4) => this.set('thrower', thrower | (item << 8));
  /** Se captura a uno: el juego deja en el equipo de enfrente el suyo. */
  catches(thrower: 0 | 2, from: 1 | 3): void {
    this.throws(thrower);
    this.set('caught', from);
    this.fake.put(PARTIES[1], this.fake.bytes(PARTIES[from], 8 + PK5_PARTY_SIZE));
    this.fake.put(SETUP + 0x90, [0]);
  }
  /** Alguien lucha a su lado. */
  companion = () => this.fake.w32(SETUP + 0x24 + 8, PARTIES[2]);
  /** El combate carga: reparte los puestos, y espera al otro. */
  loadBattle(): void {
    const { fake } = this;
    fake.w32(GAME + program.screen, SCREEN);
    fake.w32(SCREEN + 0x14, MODULE);
    fake.w32(MODULE, SETUP);
    fake.put(MODULE + 0x428, [0, 1, 2, 3]);
    fake.put(MODULE + 0x46b, [4]);
    fake.put(MODULE + 0x471, [2]);
    fake.w32(MODULE + 0x430, this.basePrize);
    fake.w32(EVENT + 8, 4);
    fake.w32(C.battleNet, MODULE);
    fake.w32(C.orders, 0x021d7001);
  }
  /** De quién es cada puesto, cuántos participan y cuántos son entrenadores del juego. */
  seats = () => [...this.fake.bytes(MODULE + 0x428, 4), this.fake.bytes(MODULE + 0x46b, 1)[0], this.fake.bytes(MODULE + 0x471, 1)[0]];
  /** De los datos del evento. */
  eventData = (at: number) => this.fake.u32(EVENT_DATA + at);
  private start(from = C.event.at): void {
    this.busy = true;
    this.fake.w32(EVENT + 4, this.fake.u32(from));
    this.fake.w32(GAME + program.map.event, EVENT);
  }

  /** El combate acaba con ese resultado, y con esos puntos apuntados: de quién, qué hueco y cuántos. */
  finish(result: 0 | 1 | 2 | 3 | 5, log: [who: number, slot: number, exp: number, evs?: number[]][] = [], prize = 500): void {
    const { fake } = this;
    fake.w32(SETUP + 0x88, prize);
    fake.w32(SETUP + 0x8c, result);
    // Cada fila va en el sitio del campo, que no es el puesto en el equipo: lo dice su último byte, contando seis por lado.
    log.forEach(([who, slot, exp, evs = []], i) => {
      const at = this.base + 0x300 + i * 76;
      fake.w32(at, who);
      const row = at + 4 + ((slot + 1) % 6) * 12;
      fake.w32(row, exp);
      fake.put(row + 5, evs);
      fake.put(row + 11, [who * 6 + slot]);
    });
    this.set('logged', log.length);
    this.set('settling', 1);
  }

  frame(received: Parameters<Duel['exchange']>[0] = []) {
    this.tick();
    return this.duel.exchange(received);
  }
  /** Lo mismo en un reto entre jugadores, como lo lleva el panel: además del reto, avanza lo de la pareja. */
  play(received: Parameters<Duel['exchange']>[0] = []) {
    this.tick();
    const out = this.duel.player.exchange(received);
    this.duel.exchange([]);
    return out;
  }

  /** Un fotograma: el código late y ejecuta lo pedido; cuando ya se ha repartido, el juego copia el equipo y vuelve al mapa. */
  private tick(): void {
    this.now += 16;
    if (this.fake.u32(this.base) !== 0) {
      this.set('beats', this.box('beats') + 1);
      const func = this.box('func');
      if (func && (func & ~1) !== this.stuck) {
        const args = (['a0', 'a1', 'a2', 'a3', 'a4', 'a5', 'a6', 'a7'] as const).map((a) => this.box(a));
        this.calls.push({ func: func & ~1, args });
        this.set('result', this.run(func & ~1, args));
        this.set('func', 0);
      }
      // El de un salvaje abre el del combate, que pasa a ser el nuestro; y anulado, acaba.
      if (this.box('wild') && this.box('phase') === PHASE.fight) this.fake.w32(EVENT + 4, this.fake.u32(C.event.at));
      if (this.box('phase') === PHASE.drop && this.busy) {
        this.dropped++;
        this.fake.w32(GAME + program.map.event, 0);
        this.set('phase', PHASE.idle);
        this.busy = false;
      }
      if (this.box('settled') && this.whitesOut) this.fake.w32(EVENT + 4, 0x02011235);
      else if (this.box('settled') && this.box('phase') === PHASE.fight) {
        // Tras un combate por conexión, el equipo de la partida se queda como estaba.
        if (this.fake.u32(SETUP) <= 1) this.fake.put(SAVE + program.save.party, this.fake.bytes(PARTIES[0], 8 + 6 * PK5_PARTY_SIZE));
        this.fake.w32(GAME + program.map.event, 0);
        this.set('phase', PHASE.over);
        this.busy = this.talks;
      }
    }
  }

  private edit(at: number, change: (d: DataView) => void): void {
    this.fake.put(at, editPartyPk5(this.fake.bytes(at, PK5_PARTY_SIZE), change)!);
  }
  private run(func: number, a: number[]): number {
    switch (func) {
      case C.trainerEvent:
        this.prepare(a[4], a[5]);
        return EVENT;
      case C.createSetup:
        return SETUP;
      case C.wildEvent:
        this.fake.w32(EVENT + 0x0c, EVENT_DATA);
        [a[0], a[2], a[3], a[4]].forEach((v, i) => this.fake.w32(EVENT_DATA + i * 4, v));
        return EVENT;
      case C.setMon:
        this.edit(a[0], (d) => d.setUint8(MON_AT.form, a[2] << 3));
        return 0;
      case C.startEvent:
        this.start(this.box('wild') ? C.wild.at : C.event.at);
        return 0;
      case C.fillDuo:
        this.fake.w32(SETUP + 0x24, PARTIES[0]);
        this.party(PARTIES[0], this.saved());
        this.fake.w32(SETUP + 0x60, BAG);
        this.foes(1, a[5]);
        this.foes(3, a[6]);
        return 0;
      case C.fillVersus:
        this.fake.w32(SETUP, 3);
        this.fake.w32(SETUP + 4, a[2]);
        [0, 1].forEach((i) => this.fake.w32(SETUP + 0x24 + i * 4, PARTIES[i]));
        this.party(PARTIES[0], this.saved());
        return 0;
      case C.versusEvent:
        this.fake.w32(EVENT + 0x0c, EVENT_DATA);
        this.fake.w32(EVENT_DATA + 8, a[2]);
        [0, 1, 0, 1].forEach((v, i) => this.fake.w32(EVENT_DATA + 0x14 + i * 4, v));
        return EVENT;
      case C.loadTrainer:
        this.foes(a[2], a[4]);
        return 0;
      case C.createMon:
        this.fake.put(a[0], encodePartyPk5(mon(a[6], a[2], { species: a[1], moves: [{ id: 1, pp: 5 }] })));
        return 0;
      case C.initMoves:
        this.edit(a[0], (d) => d.setUint16(MON_AT.moves, 1, true));
        return 0;
      case C.levelExp:
        return a[2] ** 3;
      case C.calcStats:
        this.edit(a[0], (d) => d.setUint8(MON_AT.level, Math.floor(Math.cbrt(d.getUint32(MON_AT.exp, true)) + 1e-9)));
        return 0;
      case C.levelMove: {
        const { level } = decodePartyPk5(this.fake.bytes(a[0], PK5_PARTY_SIZE))!;
        const [key, move] = [`${a[0]}-${level}`, this.learns[level]];
        if (!move || this.shown.has(key)) return 0;
        this.shown.add(key);
        return move | 0x8000;
      }
      default:
        return 0;
    }
  }
}
