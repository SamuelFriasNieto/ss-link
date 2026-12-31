import { beforeEach, describe, expect, test } from 'vitest';
import { FAKE_POINTERS, fakeLayout } from '../test/fake-code';
import { dataFor, game } from '../game';
import { runThumb } from '@ss-link/system-nds/testing';
import type { BattleCode, BattleFunction, WildCode } from './functions';
import {
  BOX,
  buildProgram,
  CALL,
  CATCH,
  COMPANION_TYPE,
  DUO_TYPE,
  ENCOUNTER,
  GAIN,
  MAX_MISSED,
  MAX_THROWS,
  MON,
  OUT_ROOM,
  OV,
  PARTY,
  PHASE,
  type Program,
  type ProgramData,
  TASK,
  TYPE,
} from './program';

const SETUP = game.setup;
const BATTLE_CTX = game.battleCtx;
const GETTER = game.getter;

const BASE = 0x023d8000;
const RAM = 0x02000000;
const STACK = 0x023ff000;
const [TASK_AT, ENCOUNTER_AT, SETUP_AT] = [0x022c0000, 0x022c0100, 0x022c0200];
const PARTIES = [0x022d0000, 0x022d1000, 0x022d2000, 0x022d3000];
const PROFILES = [0x022d4000, 0x022d4100, 0x022d4200, 0x022d4300];
const [SAVE_PARTY, SAVE_PROFILE] = [0x02270000, 0x02271000];

const fn = fakeLayout();
const code: BattleCode = { fn, encounterTaskAt: fn.callEncounter + 28, commandsPointer: FAKE_POINTERS.commands, syncPointer: FAKE_POINTERS.sync };
/** Las funciones del código de combate, de mentira. */
const FAKE_OV = { targetMenu: 0x02263000, randomTarget: 0x02253000, freeTail: 0x02247200, exit: 0x02247250, deleteBall: 0x02233f00, memoInBattle: 0x02256800 };
const WILD: WildCode = { fn: { wildTask: 0x02050c18, walkEncounter: 0x02050b08, createMon: 0x0206e108, roamers: 0x0202d9c4 }, wildTaskAt: 0x02050b8c };

describe('el código de cada programa', () => {
  test('el de HG/SS no cambia: el que lleva un estado guardado se reconoce por su huella', () => {
    // Si cambias el código a propósito, pon aquí las nuevas.
    expect([buildProgram(code, BASE, game, WILD).stamp, buildProgram(code, BASE, game).stamp]).toEqual([2118792550, 3496145766]);
  });

  test('en Platino, cada campo va donde lo tiene su combate', () => {
    const pt = dataFor('platinum') as ProgramData;
    expect(buildProgram(code, BASE, pt).stamp).not.toBe(buildProgram(code, BASE, game).stamp); // los pasos con los que acaba de capturar
    const moved = (setup: Partial<ProgramData['setup']>) => buildProgram(code, BASE, { ...pt, setup: { ...pt.setup, ...setup } }).stamp;
    for (const field of ['result', 'parties', 'profiles', 'levelUps'] as const) expect(moved({ [field]: pt.setup[field] + 4 }), field).not.toBe(moved({}));
    // Los PS de un Pokémon no tienen el mismo número en todos.
    expect(buildProgram(code, BASE, { ...pt, monData: { ...pt.monData, hp: pt.monData.hp - 1 } }).stamp).not.toBe(moved({}));
  });
});

/** El juego, solo con lo que toca este código: la memoria y las funciones a las que llama, apuntadas en `log`. */
class Machine {
  readonly ram = new Uint8Array(0x400000);
  readonly dv = new DataView(this.ram.buffer);
  readonly log: string[] = [];
  readonly program: Program = buildProgram(code, BASE, game, WILD);
  /** El tamaño de cada tipo de paquete; los demás, variable. */
  sizes = new Map([[17, 1]]);
  /** Los tipos con un sitio propio. */
  buffers = new Map<number, number>();
  /** Los datos de cada Pokémon: los que pide y cambia el reparto. Suben de nivel cada 100 puntos. */
  stats = new Map<number, Map<number, number>>();
  /** Qué aprende al llegar a un nivel, y si tiene hueco. */
  moves = new Map<number, { move: number; room: boolean }[]>();
  private mon = (at: number) => this.stats.get(at) ?? this.stats.set(at, new Map()).get(at)!;
  readonly delivered: { from: number; type: number; data: number[] }[] = [];
  r = (a: number) => this.dv.getUint32(a - RAM, true);
  w = (a: number, ...values: number[]) => values.forEach((v, i) => this.dv.setUint32(a - RAM + i * 4, v >>> 0, true));
  box = (field: number, value?: number): number => {
    if (value !== undefined) this.w(this.program.box + field * 4, value);
    return this.r(this.program.box + field * 4);
  };
  bytes = (a: number, n: number) => [...this.ram.slice(a - RAM, a - RAM + n)];
  put = (a: number, bytes: ArrayLike<number>) => this.ram.set(bytes, a - RAM);

  constructor() {
    for (const { address, bytes } of this.program.pieces) this.put(address, bytes);
  }

  /** Registros con los que nos llama el código del juego, además de los argumentos. */
  regs: Record<number, number> = {};
  private last = new Uint32Array(16);
  regs6 = () => this.last[6];

  call(address: number, ...args: number[]): number {
    const r = new Uint32Array(16);
    args.forEach((v, i) => (r[i] = v));
    [r[4], r[5], r[6], r[7], r[13]] = [41, 51, 61, 71, STACK];
    for (const [i, v] of Object.entries(this.regs)) r[Number(i)] = v;
    this.last = r;
    const game = (name: BattleFunction, run: (r: Uint32Array) => number | void): [number, (r: Uint32Array) => number | void] => [fn[name], run];
    runThumb(
      {
        r,
        load16: (a) => this.dv.getUint16(a - RAM, true),
        load32: (a) => this.r(a >>> 0),
        store32: (a, v) => this.w(a, v),
        calls: new Map([
          game('packetSize', (a) => this.sizes.get(a[0]) ?? 0xffff),
          game('hasBuffer', (a) => (this.buffers.has(a[0]) ? 1 : 0)),
          game('buffer', (a) => this.buffers.get(a[0])! + a[1] * 0x100),
          game('dispatch', (a) => void this.delivered.push({ from: a[0], type: a[1], data: this.bytes(a[3], a[2]) })),
          game('getMon', (a) => this.mon(a[0]).get(a[1]) ?? 0),
          game('setMon', (a) => void this.mon(a[0]).set(a[1], this.r(a[2]))),
          game('tryLevelUp', (a) => {
            const mon = this.mon(a[0]);
            const level = (mon.get(161) ?? 0) + 1;
            if (mon.get(MON.exp)! < level * 100) return 0;
            mon.set(161, level);
            return 1;
          }),
          // Como la del juego, antes pone el nivel que toca por la experiencia: de golpe, no de uno en uno.
          game('calcStats', (a) => {
            const mon = this.mon(a[0]);
            mon.set(161, Math.floor(mon.get(MON.exp)! / 100));
            this.log.push(`stats ${mon.get(161)}`);
          }),
          game('learnMove', (a) => {
            const at = this.r(a[1]);
            const next = this.moves.get(this.mon(a[0]).get(161)!)?.[at];
            if (!next) return 0;
            this.w(a[1], at + 1);
            this.dv.setUint16(a[2] - RAM, next.move, true);
            this.log.push(`move ${next.move}`);
            return next.room ? next.move : 0xffff;
          }),
          game('syncUpdate', () => void this.log.push('sync')),
          game('copyParty', (a) => {
            this.put(a[1], this.bytes(a[0], PARTY.mons + PARTY.max * PARTY.mon));
            for (let at = PARTY.mons; at < PARTY.mons + PARTY.max * PARTY.mon; at += PARTY.mon) {
              const stats = this.stats.get(a[0] + at);
              if (stats) this.stats.set(a[1] + at, new Map(stats));
            }
          }),
          game('freeEncounter', (a) => void this.log.push(`free ${a[0].toString(16)}`)),
          game('jumpTask', (a) => void this.log.push(`jump ${a[0].toString(16)} ${a[1] === (fn.blackout | 1) ? 'blackout' : '?'}`)),
          game('encounterTask', () => (this.log.push('game'), 0)),
          [WILD.fn.wildTask, () => (this.log.push('wild game'), 0)],
          ...Object.entries(FAKE_OV).map(
            ([name, at]) =>
              [
                at,
                (a: Uint32Array) => (this.log.push(`${name} ${[...a.slice(0, 4)].map((v) => v.toString(16)).join(' ')}`), name === 'randomTarget' ? 1 : 0),
              ] as [number, (r: Uint32Array) => number],
          ),
          [0x02001000, (a) => (this.log.push(`called ${[...a.slice(0, 4), this.r(a[13]), this.r(a[13] + 4), this.r(a[13] + 8)].join(' ')}`), 99)],
        ]),
      },
      address,
      20_000,
      address === this.program.catchCaught ? [6] : [],
    );
    return r[0];
  }

  send = (type: number, data: number[], size = data.length) => {
    this.put(0x02280000, data);
    return this.call(fn.sendData | 1, type, 0x02280000, size);
  };
  receive = (...packets: [number, number, number[]][]) => {
    let at = this.program.in + 4;
    for (const [from, type, data] of packets) {
      this.dv.setUint16(at - RAM, from, true);
      this.dv.setUint16(at - RAM + 2, type, true);
      this.dv.setUint16(at - RAM + 4, data.length, true);
      this.put(at + 8, data);
      at += (data.length + 11) & ~3;
    }
    this.w(this.program.in, at - this.program.in - 4);
  };

  /** Un equipo: cada Pokémon, su PID y un número que lo rellena (lo que ha cambiado luchando). */
  party(at: number, mons: [number, number][]): void {
    this.w(at, PARTY.max, mons.length);
    mons.forEach(([pid, fill], i) => {
      this.put(at + PARTY.mons + i * PARTY.mon, new Uint8Array(PARTY.mon).fill(fill));
      this.w(at + PARTY.mons + i * PARTY.mon, pid);
    });
  }
  mons = (at: number): [number, number][] =>
    Array.from({ length: this.r(at + PARTY.count) }, (_, i) => [
      this.r(at + PARTY.mons + i * PARTY.mon),
      this.bytes(at + PARTY.mons + i * PARTY.mon + 235, 1)[0],
    ]);

  /** Una tarea de combate de la historia, en el paso `state`. */
  battle(type: number, state = 0, result = 0): void {
    this.w(TASK_AT + TASK.state, state, ENCOUNTER_AT);
    this.w(ENCOUNTER_AT + ENCOUNTER.setup, SETUP_AT);
    this.w(SETUP_AT + SETUP.type, type, ...PARTIES, result);
    this.w(SETUP_AT + SETUP.profiles, ...PROFILES);
  }
  encounter = () => this.call(this.program.encounter, TASK_AT);

  /** Un encuentro con un salvaje: su paso va en el entorno, no en la tarea. */
  wildBattle(type = 0, state = 0, result = 0): void {
    this.w(TASK_AT + TASK.state, 0, ENCOUNTER_AT);
    this.w(ENCOUNTER_AT, state);
    this.w(ENCOUNTER_AT + ENCOUNTER.setup, SETUP_AT);
    this.w(SETUP_AT + SETUP.type, type, ...PARTIES, result);
    this.w(SETUP_AT + SETUP.profiles, ...PROFILES);
  }
  wild = () => this.call(this.program.wild!, TASK_AT);
}

let m: Machine;
beforeEach(() => {
  m = new Machine();
  m.box(BOX.active, 1);
});

describe('mandar', () => {
  test('los paquetes se apuntan en orden, con su tipo y su tamaño', () => {
    expect(m.send(23, [1, 2, 3, 4, 5])).toBe(1);
    expect(m.call(fn.sendHuge | 1, 24, 0x02280000, 4)).toBe(1);
    expect(m.bytes(m.program.out, 24)).toEqual([20, 0, 0, 0, 23, 0, 5, 0, 1, 2, 3, 4, 5, 0, 0, 0, 24, 0, 4, 0, 1, 2, 3, 4]);
  });

  test('si el tipo tiene un tamaño fijo, vale ese y no el que dicen', () => {
    m.send(17, [9, 9, 9], 0);
    expect(m.bytes(m.program.out, 9)).toEqual([8, 0, 0, 0, 17, 0, 1, 0, 9]);
  });

  test('lo que no cabe no se apunta, y el juego se entera', () => {
    m.w(m.program.out, OUT_ROOM - 8);
    expect(m.send(23, [1, 2, 3, 4])).toBe(0);
    expect(m.r(m.program.out)).toBe(OUT_ROOM - 8);
  });

  test('sin un combate en pareja no se manda nada', () => {
    m.box(BOX.active, 0);
    expect(m.send(23, [1])).toBe(0);
    expect(m.r(m.program.out)).toBe(0);
  });
});

test.each([
  [0, [0, 2, 1, 1, 0]],
  [1, [1, 2, 1, 1, 0]],
])('siendo el jugador %i, el juego cree que hay dos conectados', (side, expected) => {
  m.box(BOX.side, side);
  expect([m.call(fn.netId | 1), m.call(fn.connectedCount | 1), ...[0, 1, 2].map((i) => m.call(fn.isConnected | 1, i))]).toEqual(expected);
  expect(m.call(fn.sendRoom | 1)).toBe(264);
});

test('fuera de un combate en pareja contesta como el juego sin conexión', () => {
  m.box(BOX.side, 1);
  m.box(BOX.active, 0);
  expect([m.call(fn.netId | 1), m.call(fn.connectedCount | 1), m.call(fn.isConnected | 1, 0)]).toEqual([0, 0, 0]);
});

describe('cada fotograma', () => {
  test('reparte lo que ha llegado, en orden y una sola vez', () => {
    m.receive([0, 23, [1, 2, 3]], [1, 17, [7]], [1, 23, []]);
    m.call(m.program.tick);
    m.call(m.program.tick);
    expect(m.delivered).toEqual([
      { from: 0, type: 23, data: [1, 2, 3] },
      { from: 1, type: 17, data: [7] },
      { from: 1, type: 23, data: [] },
    ]);
    expect(m.log).toEqual(['sync', 'sync']);
    expect(m.box(BOX.beats)).toBe(2);
  });

  test('si el tipo tiene un sitio propio, los datos se dejan ahí', () => {
    m.buffers.set(27, 0x02290000);
    m.receive([1, 27, [5, 6, 7, 8, 9]]);
    m.call(m.program.tick);
    expect(m.bytes(0x02290100, 5)).toEqual([5, 6, 7, 8, 9]);
    expect(m.delivered).toEqual([{ from: 1, type: 27, data: [5, 6, 7, 8, 9] }]);
  });

  const ask = (...condition: number[]) => {
    m.w(m.program.box + BOX.func * 4, 0x02001001, 1, 2, 3, 4, 5, 6, 7);
    m.w(m.program.box + BOX.ifAddress * 4, ...condition);
    m.box(BOX.call, CALL.asked);
    m.call(m.program.tick);
  };

  test('hace la llamada que se le pide, una vez, y deja lo que devuelve', () => {
    m.box(BOX.active, 0);
    ask(0, 0);
    m.call(m.program.tick);
    expect(m.log).toEqual(['called 1 2 3 4 5 6 7']);
    expect([m.box(BOX.call), m.box(BOX.returned)]).toEqual([CALL.done, 99]);
  });

  test('si la condición ya no se cumple, no la hace y lo dice', () => {
    m.box(BOX.active, 0);
    m.w(0x02290000, 5);
    ask(0x02290000, 0);
    expect([m.log, m.box(BOX.call)]).toEqual([[], CALL.refused]);
    ask(0x02290000, 5);
    expect(m.log).toHaveLength(1);
  });
});

describe('retener un combate de la historia', () => {
  test.each([
    ['un entrenador', TYPE.trainer],
    ['un entrenador con dos Pokémon a la vez', TYPE.trainer | TYPE.doubles],
    ['dos entrenadores', TYPE.trainer | TYPE.doubles | TYPE.tag],
    ['uno con un acompañante de la historia', COMPANION_TYPE],
  ])('%s: espera hasta que se decide, y a solas sigue como si nada', (_what, type) => {
    m.battle(type);
    m.box(BOX.armed, 1);
    expect([m.encounter(), m.encounter()]).toEqual([0, 0]);
    expect(m.log).toEqual([]);
    expect([m.box(BOX.phase), m.box(BOX.task), m.box(BOX.setup)]).toEqual([PHASE.held, TASK_AT, SETUP_AT]);
    m.box(BOX.phase, PHASE.alone);
    m.encounter();
    expect(m.log).toEqual(['game']);
    expect([m.box(BOX.phase), m.box(BOX.task)]).toEqual([PHASE.idle, 0]);
  });

  test.each([
    ['un salvaje', 0],
    ['uno que el juego te deja perder', TYPE.trainer | 0x800],
    ['la Torre Batalla', TYPE.trainer | TYPE.frontier],
    ['la Torre Batalla con un acompañante', COMPANION_TYPE | TYPE.frontier],
    ['un acompañante sin la IA', TYPE.trainer | TYPE.doubles | TYPE.multi],
  ])('%s no se retiene', (_what, type) => {
    m.battle(type);
    m.box(BOX.armed, 1);
    m.encounter();
    expect([m.log, m.box(BOX.phase)]).toEqual([['game'], PHASE.idle]);
  });

  test('si no se ha pedido, tampoco', () => {
    m.battle(TYPE.trainer);
    m.encounter();
    expect([m.log, m.box(BOX.phase)]).toEqual([['game'], PHASE.idle]);
  });

  test('la tarea que deja quieto al compañero dura mientras espera', () => {
    m.box(BOX.phase, PHASE.held);
    expect(m.call(m.program.wait, TASK_AT)).toBe(0);
    m.box(BOX.phase, PHASE.idle);
    expect(m.call(m.program.wait, TASK_AT)).toBe(1);
  });
});

describe('repartir la experiencia, cuando el combate acaba y antes de que el juego mire quién evoluciona', () => {
  const settle = (side: number, gains: { exp: number; evs?: number[] }[], result = 1) => {
    m.battle(DUO_TYPE, 2, result);
    m.box(BOX.side, side);
    m.box(BOX.phase, PHASE.fight);
    m.box(BOX.setup, SETUP_AT);
    gains.forEach(({ exp, evs = [1, 2, 3, 4, 5, 6] }, i) => {
      m.w(m.program.gains + i * GAIN.size, exp);
      m.put(m.program.gains + i * GAIN.size + GAIN.evs, evs);
    });
    m.call(m.program.tick);
  };
  const mon = (side: number, i: number) => PARTIES[side * 2] + PARTY.mons + i * PARTY.mon;

  test.each([0, 1])('siendo el jugador %i, cada uno recibe lo suyo y sube los niveles que le tocan', (side) => {
    m.stats.set(
      mon(side, 0),
      new Map([
        [MON.exp, 450],
        [161, 4],
      ]),
    );
    settle(side, [{ exp: 200 }, { exp: 0 }, { exp: 10, evs: [0, 0, 9, 0, 0, 0] }]);
    expect(m.stats.get(mon(side, 0))).toEqual(
      new Map([[MON.exp, 650], [161, 6], ...[1, 2, 3, 4, 5, 6].map((v, i) => [MON.firstEv + i, v] as [number, number])]),
    );
    expect(m.stats.has(mon(side, 1))).toBe(false);
    expect(m.stats.get(mon(side, 2))!.get(MON.firstEv + 2)).toBe(9);
    expect(m.log).toEqual(['sync', 'stats 6']);
    // El juego busca quién evoluciona en el equipo del primer sitio: tiene que ser el propio.
    expect(m.r(SETUP_AT + SETUP.parties)).toBe(PARTIES[side * 2]);
    expect(m.r(SETUP_AT + SETUP.parties + 8)).toBe(PARTIES[2 - side * 2]);
    expect([m.r(SETUP_AT + SETUP.levelUps), m.box(BOX.levelUps)]).toEqual([1, 1]);
  });

  test('con el combate en marcha no se reparte nada, y después, una sola vez', () => {
    settle(1, [{ exp: 50 }], 0);
    expect(m.stats.size).toBe(0);
    settle(1, [{ exp: 50 }]);
    m.call(m.program.tick);
    expect(m.stats.get(mon(1, 0))!.get(MON.exp)).toBe(50);
    expect(m.r(SETUP_AT + SETUP.parties)).toBe(PARTIES[2]);
  });

  test('aprende los movimientos de cada nivel, y apunta los que no caben', () => {
    m.moves.set(1, [
      { move: 33, room: true },
      { move: 45, room: false },
    ]);
    m.moves.set(2, [{ move: 75, room: false }]);
    settle(0, [{ exp: 0 }, { exp: 250 }]);
    expect(m.log.filter((l) => l.startsWith('move'))).toEqual(['move 33', 'move 45', 'move 75']);
    expect([0, 4, 8].map((o) => m.r(m.program.missed + o))).toEqual([2, (1 << 16) | 45, (1 << 16) | 75]);
  });

  test('más movimientos sin hueco de los que caben en la lista no pisan nada', () => {
    m.moves.set(
      1,
      Array.from({ length: MAX_MISSED + 4 }, (_, i) => ({ move: i + 1, room: false })),
    );
    const after = m.program.missed + (MAX_MISSED + 1) * 4;
    m.w(after, 0xabcd);
    settle(0, [{ exp: 100 }]);
    expect(m.r(m.program.missed)).toBe(MAX_MISSED);
    expect(m.r(after)).toBe(0xabcd);
  });

  // Los que no han entrado en el combate, si ganan su parte (ADR 0044).
  describe.each([0, 1])('siendo el jugador %i, los que se quedaron fuera', (side) => {
    beforeEach(() => {
      m.party(SAVE_PARTY, [
        [1, 10],
        [2, 10],
        [3, 10],
        [4, 14],
        [5, 15],
        [6, 16],
      ]);
      m.party(PARTIES[side * 2], [
        [1, 77],
        [2, 78],
        [3, 79],
      ]);
      m.box(BOX.party, SAVE_PARTY);
    });

    test('se ponen detrás de los que lucharon, cobran y suben de nivel', () => {
      m.put(m.program.joins, [4 + 1, 5 + 1, 0]); // los huecos 4 y 5 del equipo
      settle(side, [{ exp: 10 }, { exp: 0 }, { exp: 0 }, { exp: 120 }, { exp: 30 }]);
      expect(m.mons(PARTIES[side * 2])).toEqual([
        [1, 77],
        [2, 78],
        [3, 79],
        [5, 15],
        [6, 16],
      ]);
      expect([0, 3, 4].map((i) => m.stats.get(mon(side, i))?.get(MON.exp))).toEqual([10, 120, 30]);
      expect(m.stats.has(mon(side, 5))).toBe(false);
      // El bit es el del sitio en el que el juego mira quién evoluciona.
      expect(m.r(SETUP_AT + SETUP.levelUps)).toBe(1 << 3);
    });

    test('nunca hay más de seis', () => {
      m.put(m.program.joins, [1, 2, 3, 4, 5, 6]);
      settle(side, [{ exp: 10 }]);
      expect(m.mons(PARTIES[side * 2])).toHaveLength(6);
    });

    test('si no ganan nada, se quedan fuera', () => {
      settle(side, [{ exp: 10 }]);
      expect(m.mons(PARTIES[side * 2])).toHaveLength(3);
    });
  });
});

describe('cerrar el combate', () => {
  const MINE = [
    [1, 10],
    [2, 10],
    [3, 10],
    [4, 10],
    [5, 10],
    [6, 10],
  ] as [number, number][];
  const after = (side: number, result: number) => {
    m.battle(DUO_TYPE, 3, result);
    m.box(BOX.side, side);
    m.box(BOX.phase, PHASE.fight);
    m.box(BOX.task, TASK_AT);
    m.box(BOX.party, SAVE_PARTY);
    m.box(BOX.profile, SAVE_PROFILE);
    m.party(SAVE_PARTY, MINE);
    m.put(SAVE_PROFILE, new Uint8Array(32).fill(0xaa));
    PROFILES.forEach((p, i) => m.put(p, new Uint8Array(32).fill(i + 1)));
    // Han luchado los tres primeros de cada uno; `side * 2` es el sitio de los míos.
    m.party(PARTIES[side * 2], [
      [1, 77],
      [2, 78],
      [3, 79],
    ]);
    m.party(PARTIES[2 - side * 2], [
      [91, 50],
      [92, 50],
    ]);
    return m.encounter();
  };

  test.each([0, 1])('siendo el jugador %i, la partida sigue con sus seis, su ficha, y los que han luchado al día', (side) => {
    after(side, 1);
    const expected = [
      [1, 77],
      [2, 78],
      [3, 79],
      [4, 10],
      [5, 10],
      [6, 10],
    ];
    // El juego copia a la partida lo que haya en el primer sitio: tiene que ser justo lo suyo.
    expect(m.mons(SAVE_PARTY)).toEqual(expected);
    expect(m.mons(PARTIES[0])).toEqual(expected);
    expect(m.bytes(PROFILES[0], 32)).toEqual(new Array(32).fill(0xaa));
    expect(m.log).toEqual(['game']);
    expect([m.box(BOX.phase), m.box(BOX.result), m.box(BOX.task)]).toEqual([PHASE.done, 1, 0]);
  });

  test('si ya se ha repartido la experiencia, el equipo del compañero está en el primer sitio', () => {
    m.battle(DUO_TYPE, 3, 1);
    for (const [field, value] of [
      [BOX.side, 1],
      [BOX.phase, PHASE.fight],
      [BOX.task, TASK_AT],
      [BOX.party, SAVE_PARTY],
      [BOX.profile, SAVE_PROFILE],
      [BOX.settled, 1],
    ])
      m.box(field, value);
    m.party(SAVE_PARTY, MINE);
    m.party(PARTIES[0], [[2, 99]]);
    m.party(PARTIES[2], [[91, 50]]);
    m.encounter();
    expect(m.mons(SAVE_PARTY).map(([, fill]) => fill)).toEqual([10, 99, 10, 10, 10, 10]);
  });

  test('si pierden, al retado lo lleva su guion al Centro Pokémon', () => {
    after(0, 2);
    expect(m.log).toEqual(['game']);
    expect(m.box(BOX.result)).toBe(2);
  });

  test('al compañero, que no tiene guion, lo llevamos nosotros', () => {
    expect(after(1, 2)).toBe(0);
    expect(m.log).toEqual([`free ${ENCOUNTER_AT.toString(16)}`, `jump ${TASK_AT.toString(16)} blackout`]);
    expect(m.mons(SAVE_PARTY)[0]).toEqual([1, 77]);
  });

  test('al compañero retenido ante el mismo miembro de la Liga, con guion, lo lleva su guion: un solo `WhiteOut` (ADR 0057)', () => {
    m.box(BOX.scripted, 1);
    after(1, 2);
    expect(m.log).toEqual(['game']);
    expect(m.mons(SAVE_PARTY)[0]).toEqual([1, 77]);
  });

  describe('ganar sin nadie en pie: el primero se queda con 1 PS antes de volver al mapa, que en HG/SS se cuelga si no', () => {
    /** Los PS con los que acaba cada uno en la partida (null, un huevo), y con cuáles los copia el juego a ella. */
    const closing = (side: number, result: number, before: (number | null)[]) => {
      before.forEach((hp, i) =>
        m.stats.set(
          SAVE_PARTY + PARTY.mons + i * PARTY.mon,
          new Map([
            [MON.isEgg, hp === null ? 1 : 0],
            [game.monData.hp, hp ?? 0],
          ]),
        ),
      );
      after(side, result);
      return [SAVE_PARTY, PARTIES[0]].map((party) => before.map((_, i) => m.stats.get(party + PARTY.mons + i * PARTY.mon)?.get(game.monData.hp)));
    };
    const both = (hp: number[]) => [hp, hp];

    test.each([
      ['el retado gana', 0, 1],
      ['el compañero gana', 1, 1],
      ['se captura', 0, 4],
      ['se huye', 1, 5],
    ])('%s', (_what, side, result) => {
      expect(closing(side, result, [0, 0, 0, 0, 0, 0])).toEqual(both([1, 0, 0, 0, 0, 0]));
    });

    test('un huevo no vale: el primero que no lo sea', () => {
      expect(closing(0, 1, [null, 0, 0, null, 0, 0])).toEqual(both([0, 1, 0, 0, 0, 0]));
    });

    test('con alguien en pie, aunque sea el último y no haya luchado, no cambia nada', () => {
      expect(closing(0, 1, [0, 0, 0, 0, 0, 7])).toEqual(both([0, 0, 0, 0, 0, 7]));
    });

    test.each([
      ['perder', 2],
      ['empatar', 3],
    ])('%s: al Centro Pokémon, como están', (_what, result) => {
      expect(closing(0, result, [0, 0, 0, 0, 0, 0])).toEqual(both([0, 0, 0, 0, 0, 0]));
    });
  });

  test('un Pokémon que no estaba en la partida no entra en ella', () => {
    m.party(PARTIES[2], []);
    after(1, 1);
    expect(m.mons(SAVE_PARTY).map(([pid]) => pid)).toEqual([1, 2, 3, 4, 5, 6]);
  });

  test.each([
    ['capturar', 4],
    ['huir', 5],
  ])('al compañero, %s no lo lleva al Centro Pokémon: para el juego es ganar', (_what, result) => {
    after(1, result);
    expect(m.log).toEqual(['game']);
  });

  test('al compañero, un empate sí, como hace el juego', () => {
    after(1, 3);
    expect(m.log).toEqual([`free ${ENCOUNTER_AT.toString(16)}`, `jump ${TASK_AT.toString(16)} blackout`]);
  });

  test('el de otra tarea no se toca', () => {
    m.battle(TYPE.trainer, 3, 1);
    m.party(SAVE_PARTY, MINE);
    m.encounter();
    expect([m.log, m.box(BOX.phase)]).toEqual([['game'], PHASE.idle]);
  });
});

describe('los salvajes en pareja', () => {
  const ROAMER = 0x100;
  const alone = () => {
    m.box(BOX.phase, PHASE.alone);
    m.wild();
    m.log.length = 0;
  };

  test('el encuentro de andar pasa por aquí', () => {
    expect(m.program.pieces).toContainEqual({ address: WILD.wildTaskAt, bytes: new Uint8Array(Uint32Array.of(m.program.wild!).buffer) });
  });

  test('sin las funciones de los salvajes, el encuentro de andar no se toca', () => {
    const without = buildProgram(code, BASE, game, null);
    expect(without.wild).toBeNull();
    expect(without.pieces.some((p) => p.address === WILD.wildTaskAt)).toBe(false);
  });

  test('armado, un salvaje corriente espera hasta que se decide, y a solas sigue como si nada', () => {
    m.wildBattle();
    m.box(BOX.armedWild, 1);
    expect([m.wild(), m.wild()]).toEqual([0, 0]);
    expect(m.log).toEqual([]);
    expect([m.box(BOX.phase), m.box(BOX.task), m.box(BOX.setup)]).toEqual([PHASE.held, TASK_AT, SETUP_AT]);
    m.box(BOX.phase, PHASE.alone);
    m.wild();
    expect(m.log).toEqual(['wild game']);
    expect([m.box(BOX.phase), m.box(BOX.task)]).toEqual([PHASE.idle, 0]);
  });

  test('armado, de cada dos encuentros uno se suelta entero, sin combate', () => {
    m.box(BOX.armedWild, 1);
    m.wildBattle();
    m.wild();
    alone();
    m.wildBattle();
    expect(m.wild()).toBe(1);
    expect(m.log).toEqual([`free ${ENCOUNTER_AT.toString(16)}`]);
    expect(m.box(BOX.phase)).toBe(PHASE.idle);
    m.log.length = 0;
    m.wildBattle();
    expect(m.wild()).toBe(0);
    expect(m.box(BOX.phase)).toBe(PHASE.held);
  });

  test('anulado mientras espera: se suelta entero, sin combate', () => {
    m.box(BOX.armedWild, 1);
    m.wildBattle();
    m.wild();
    m.box(BOX.phase, PHASE.drop);
    expect(m.wild()).toBe(1);
    expect(m.log).toEqual([`free ${ENCOUNTER_AT.toString(16)}`]);
    expect([m.box(BOX.phase), m.box(BOX.task)]).toEqual([PHASE.idle, 0]);
  });

  test('sin armar, sigue como siempre y no cuenta', () => {
    m.wildBattle();
    m.wild();
    expect([m.log, m.box(BOX.phase)]).toEqual([['wild game'], PHASE.idle]);
    m.box(BOX.armedWild, 1);
    m.wildBattle();
    expect(m.wild()).toBe(0);
    expect(m.box(BOX.phase)).toBe(PHASE.held);
  });

  test('un errante no se retiene', () => {
    m.box(BOX.armedWild, 1);
    m.wildBattle(ROAMER);
    m.wild();
    expect([m.log, m.box(BOX.phase)]).toEqual([['wild game'], PHASE.idle]);
  });

  test('ya en otro paso, el juego sigue', () => {
    m.box(BOX.armedWild, 1);
    m.wildBattle(0, 2);
    m.wild();
    expect([m.log, m.box(BOX.phase)]).toEqual([['wild game'], PHASE.idle]);
  });

  describe('abandonar: el modo por conexión lo da por perdido, pero con alguien en pie es huir', () => {
    const fled = (side: number, hp: number[]) => {
      m.battle(DUO_TYPE & ~TYPE.trainer, 3, 2);
      for (const [field, value] of [
        [BOX.side, side],
        [BOX.phase, PHASE.fight],
        [BOX.task, TASK_AT],
        [BOX.party, SAVE_PARTY],
        [BOX.profile, SAVE_PROFILE],
      ])
        m.box(field, value);
      m.party(SAVE_PARTY, [
        [1, 10],
        [2, 10],
      ]);
      m.party(PARTIES[0], [[1, 77]]);
      m.party(PARTIES[2], [[91, 50]]);
      [PARTIES[0], PARTIES[2]].forEach((at, i) => m.stats.set(at + PARTY.mons, new Map([[game.monData.hp, hp[i]]])));
      return m.encounter();
    };

    test.each([0, 1])('siendo el jugador %i, con alguien en pie, cuenta como huir y nadie va al Centro Pokémon', (side) => {
      fled(side, [0, 12]);
      expect([m.box(BOX.result), m.r(SETUP_AT + SETUP.result)]).toEqual([5, 5]);
      expect(m.log).toEqual(['game']);
    });

    test('si no queda nadie en pie, han perdido', () => {
      fled(1, [0, 0]);
      expect(m.box(BOX.result)).toBe(2);
      expect(m.log).toEqual([`free ${ENCOUNTER_AT.toString(16)}`, `jump ${TASK_AT.toString(16)} blackout`]);
    });

    test('contra entrenadores no cambia nada', () => {
      m.battle(DUO_TYPE, 3, 2);
      for (const [field, value] of [
        [BOX.side, 0],
        [BOX.phase, PHASE.fight],
        [BOX.task, TASK_AT],
        [BOX.party, SAVE_PARTY],
        [BOX.profile, SAVE_PROFILE],
      ])
        m.box(field, value);
      m.party(PARTIES[0], [[1, 77]]);
      m.stats.set(PARTIES[0] + PARTY.mons, new Map([[game.monData.hp, 9]]));
      m.encounter();
      expect(m.box(BOX.result)).toBe(2);
    });
  });

  test('el retado: lo que el juego ha metido en su equipo del combate al capturar pasa a la lista de capturados', () => {
    m.wildBattle(DUO_TYPE & ~TYPE.trainer, 3, 4);
    for (const [field, value] of [
      [BOX.side, 0],
      [BOX.phase, PHASE.fight],
      [BOX.task, TASK_AT],
      [BOX.party, SAVE_PARTY],
      [BOX.profile, SAVE_PROFILE],
    ])
      m.box(field, value);
    m.party(SAVE_PARTY, [
      [1, 10],
      [2, 10],
      [3, 10],
      [4, 10],
    ]);
    m.party(PARTIES[0], [
      [1, 77],
      [2, 78],
      [3, 79],
      [99, 33],
    ]);
    m.wild();
    expect(m.r(m.program.catches)).toBe(1);
    const entry = m.program.catches + 4;
    expect([m.bytes(entry, 2), m.r(entry + CATCH.mon), m.bytes(entry + CATCH.mon + 235, 1)[0]]).toEqual([[0, 0], 99, 33]);
    expect(m.mons(SAVE_PARTY).map(([pid]) => pid)).toEqual([1, 2, 3, 4]);
  });

  test('contra entrenadores, nada pasa a la lista', () => {
    m.battle(DUO_TYPE, 3, 1);
    for (const [field, value] of [
      [BOX.side, 0],
      [BOX.phase, PHASE.fight],
      [BOX.task, TASK_AT],
      [BOX.party, SAVE_PARTY],
      [BOX.profile, SAVE_PROFILE],
    ])
      m.box(field, value);
    m.party(SAVE_PARTY, [[1, 10]]);
    m.party(PARTIES[0], [
      [1, 77],
      [99, 33],
    ]);
    m.encounter();
    expect(m.r(m.program.catches)).toBe(0);
  });

  test('al acabar, el retado se queda con lo suyo antes de que el juego lo copie a la partida', () => {
    m.wildBattle(DUO_TYPE & ~TYPE.trainer, 3, 4);
    for (const [field, value] of [
      [BOX.side, 0],
      [BOX.phase, PHASE.fight],
      [BOX.task, TASK_AT],
      [BOX.party, SAVE_PARTY],
      [BOX.profile, SAVE_PROFILE],
    ])
      m.box(field, value);
    m.party(SAVE_PARTY, [
      [1, 10],
      [2, 10],
      [3, 10],
      [4, 10],
    ]);
    m.party(PARTIES[0], [
      [1, 77],
      [2, 78],
      [3, 79],
    ]);
    m.put(SAVE_PROFILE, new Uint8Array(32).fill(0xaa));
    m.wild();
    expect(m.mons(PARTIES[0])).toEqual([
      [1, 77],
      [2, 78],
      [3, 79],
      [4, 10],
    ]);
    expect(m.bytes(PROFILES[0], 32)).toEqual(new Array(32).fill(0xaa));
    expect(m.log).toEqual(['wild game']);
    expect([m.box(BOX.phase), m.box(BOX.result), m.box(BOX.task)]).toEqual([PHASE.done, 4, 0]);
  });
});

describe('capturar en los salvajes en pareja', () => {
  const CTX = 0x02200000;
  const BS = 0x02210000;
  const GW = 0x02220000;
  const MON_AT = 0x02230000;
  const hp = (battler: number, value: number) => m.w(CTX + BATTLE_CTX.hp + battler * BATTLE_CTX.battleMon, value);
  const action = (battler: number, item: number, page: number, target = 0) => m.w(CTX + BATTLE_CTX.actions + battler * 16 + 4, target, item | (page << 16));
  beforeEach(() => {
    for (const [name, at] of Object.entries(FAKE_OV)) m.w(m.program.ov + OV[name as keyof typeof FAKE_OV] * 4, at | 1);
    m.w(m.program.ov + OV.act * 4, 13);
    m.w(m.program.ov + OV.pickTarget * 4, 6);
    hp(1, 20);
    hp(3, 15);
  });

  test('al mirar si hay sitio para capturar, cuenta el equipo de la partida, no el del combate', () => {
    m.box(BOX.party, SAVE_PARTY);
    m.party(SAVE_PARTY, [
      [1, 1],
      [2, 1],
      [3, 1],
      [4, 1],
      [5, 1],
    ]);
    expect(m.call(m.program.catchCount, 0x022d0000)).toBe(5);
  });

  describe('lo elegido en la mochila', () => {
    const chosen = (battler: number, item: number, page: number) => {
      action(battler, item, page);
      // r4: quién elige; r5: su paso, al principio de `ctx`; r7: el combate.
      m.regs = { 4: battler, 5: CTX + battler, 7: BS };
      m.call(m.program.catchTarget, 0, 0, item | (page << 16), 0);
      return m.bytes(CTX + battler, 1)[0];
    };

    test('una Ball con dos salvajes: el menú de elegir blanco, solo entre ellos', () => {
      expect(chosen(2, 4, 2)).toBe(6);
      expect(m.log).toEqual([`targetMenu ${BS.toString(16)} ${CTX.toString(16)} 400 2`]);
    });

    test('con uno solo, ese es el blanco', () => {
      hp(1, 0);
      expect(chosen(2, 4, 2)).toBe(13);
      expect(m.r(CTX + BATTLE_CTX.actions + 2 * 16 + 4)).toBe(3);
      expect(m.log).toEqual([]);
    });

    test('los pasos son los que tiene cada juego (en Diamante, 5 y 12)', () => {
      m.w(m.program.ov + OV.act * 4, 12);
      m.w(m.program.ov + OV.pickTarget * 4, 5);
      expect(chosen(2, 4, 2)).toBe(5);
      expect(chosen(0, 17, 0)).toBe(12);
    });

    test('otro objeto, como siempre', () => {
      expect(chosen(0, 17, 0)).toBe(13);
      expect(m.log).toEqual([]);
    });
  });

  describe('el blanco de la Ball', () => {
    const aim = (battler: number) => m.call(m.program.catchAim, BS, CTX, battler);

    test('es el elegido, y se apunta quién la lanza y cuál', () => {
      action(2, 4, 2, 3);
      expect(aim(2)).toBe(3);
      expect([m.r(m.program.throws), m.r(m.program.throws + 4)]).toEqual([1, 4 | (2 << 16)]);
    });

    test('otro objeto, el del juego', () => {
      action(0, 17, 0, 3);
      expect(aim(0)).toBe(1);
      expect(m.log).toEqual([expect.stringMatching(new RegExp(`^randomTarget ${BS.toString(16)} ${CTX.toString(16)} 0 `))]);
      expect(m.r(m.program.throws)).toBe(0);
    });
  });

  describe('la Ball sale', () => {
    const start = (target: number) => {
      m.w(GW + GETTER.captureType, 0);
      m.regs = { 4: GW, 6: CTX, 7: target };
      return m.call(m.program.catchStart);
    };

    test('hacia un salvaje que sigue ahí: como siempre', () => {
      start(3);
      expect(m.log).toEqual([]);
    });

    test('con la lista llena, una Ball sin blanco no marca como devuelta otra que sí se lanzó', () => {
      for (let i = 0; i < MAX_THROWS; i++) {
        action(0, 4, 2, 3);
        m.call(m.program.catchAim, BS, CTX, 0);
      }
      action(2, 4, 2, 3);
      m.call(m.program.catchAim, BS, CTX, 2); // ya no cabe
      hp(3, 0);
      start(3);
      expect(m.r(m.program.throws)).toBe(MAX_THROWS);
      expect(Array.from({ length: MAX_THROWS }, (_, i) => m.r(m.program.throws + 4 + i * 4) >>> CATCH.returnedShift)).toEqual(new Array(MAX_THROWS).fill(0));
    });

    test('caben las Balls de un combate largo', () => {
      expect(MAX_THROWS).toBeGreaterThanOrEqual(100);
    });

    test('si su blanco ya ha sido capturado, se devuelve sin lanzarla', () => {
      action(0, 4, 2, 3);
      m.call(m.program.catchAim, BS, CTX, 0);
      hp(3, 0);
      start(3);
      expect(m.log.at(-1)).toMatch(/^freeTail/);
      expect(m.r(m.program.throws + 4) >>> CATCH.returnedShift).toBe(1);
    });
  });

  describe('capturado', () => {
    const caught = (thrower: number, battler: number) => {
      m.w(CTX + BATTLE_CTX.attacker, thrower);
      m.w(GW, BS, CTX, 0x02250000);
      m.w(GW + GETTER.ballId, 5);
      m.put(MON_AT, new Uint8Array(PARTY.mon).fill(0x5a));
      m.regs = { 4: GW, 7: battler };
      return m.call(m.program.catchCaught, MON_AT);
    };
    const entry = (i: number) => m.program.catches + 4 + i * CATCH.size;

    test('si queda el otro: se guarda, deja el campo y el combate sigue', () => {
      caught(0, 1);
      expect(m.r(m.program.catches)).toBe(1);
      expect(m.bytes(entry(0), 2)).toEqual([0, 5]);
      expect(m.bytes(entry(0) + CATCH.mon, PARTY.mon)).toEqual(new Array(PARTY.mon).fill(0x5a));
      expect(m.r(CTX + BATTLE_CTX.hp + BATTLE_CTX.battleMon)).toBe(0);
      expect(m.stats.get(MON_AT)?.get(game.monData.hp)).toBe(0);
      // Antes de guardarlo, el juego le pone la Ball, el lugar y los datos del retado, como al capturar a solas.
      expect(m.log[0]).toMatch(new RegExp(`^memoInBattle ${BS.toString(16)} ${CTX.toString(16)} ${MON_AT.toString(16)} `));
      expect(m.log[1]).toMatch(/^deleteBall 2250000/);
      expect(m.log.at(-1)).toMatch(/^exit/);
      expect([m.r(GW + GETTER.state), m.r(GW + GETTER.counter)]).toEqual([32, 1]);
    });

    test('lo del compañero, aunque sea el último: se guarda y el combate acaba capturado', () => {
      hp(3, 0);
      caught(2, 1);
      expect(m.bytes(entry(0), 1)).toEqual([2]);
      expect(m.r(GW + GETTER.state)).toBe(33);
      expect(m.log.at(-1)).toMatch(/^exit/);
    });

    test('lo del retado cuando es el último: como el juego, con su ficha y su mote', () => {
      hp(3, 0);
      expect(caught(0, 1)).toBe(BS);
      expect(m.regs6()).toBe(MON_AT);
      expect([m.r(m.program.catches), m.log]).toEqual([0, []]);
    });
  });
});

// Los estados de guardado de las versiones publicadas traen en marcha la tarea de cada fotograma, que entra por aquí: si se
// moviera, al cambiar el código por el de esta versión el juego saltaría a mitad de una instrucción.
test('la tarea de cada fotograma no cambia de sitio', () => {
  expect(m.program.tick - BASE).toBe(0xac | 1);
});

test('una función que no empieza en un múltiplo de 4 también se sustituye', () => {
  const odd = buildProgram({ ...code, fn: { ...fn, netId: fn.netId + 2 } }, BASE, game);
  for (const { address, bytes } of odd.pieces) m.put(address, bytes);
  m.box(BOX.side, 1);
  expect(m.call((fn.netId + 2) | 1)).toBe(1);
});
