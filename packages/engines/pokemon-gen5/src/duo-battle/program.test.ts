import { runThumb } from '@ss-link/system-nds/testing';
import { describe, expect, test } from 'vitest';
import { DUO_CODE } from '../test/fake-duo';
import { FakeMemory } from '../test/fake-memory';
import { BLOCK_SIZE, buildProgram, EVOLVE_STEP, FIRST_ORDER, HEADER, LOG_ENTRY, LOG_MAX, PATIENCE, PHASE, QUEUE_SIZE, ROW, ROW_SLOT, TO_ALL } from './program';

const BASE = 0x023d0000;
const EXP = 0x023d8e84;
const [STACK, EVENT, STEP, DATA, SETUP] = [0x023ff000, 0x022c0000, 0x022c0100, 0x022c0200, 0x022c1000];
const { event, giveExp, netCall } = DUO_CODE;

/** A dónde salta un `bl`. */
const target = ({ address, bytes }: { address: number; bytes: Uint8Array }) => {
  const [high, low] = new Uint16Array(bytes.slice().buffer);
  return address + 4 + (((high << 21) >> 21) << 12) + ((low & 0x7ff) << 1);
};

type Call = (r: Uint32Array) => number | void;
function game() {
  const fake = new FakeMemory();
  const program = buildProgram(DUO_CODE, BASE, EXP);
  for (const { address, bytes } of program.pieces) fake.put(address, bytes);
  const load16 = (a: number) => (fake.u32(a & ~3) >>> ((a & 2) * 8)) & 0xffff;
  const run = (start: number, args: number[], calls: [number, Call][] = [], stack: number[] = []) => {
    const r = new Uint32Array(16);
    args.forEach((v, i) => (r[i] = v));
    r[13] = STACK;
    stack.forEach((v, i) => fake.w32(STACK + i * 4, v));
    runThumb({ r, load16, load32: fake.u32, store32: fake.w32, calls: new Map(calls.map(([at, f]) => [at & ~1, f])) }, start, 40_000);
    return r[0];
  };
  const box = (name: keyof typeof program.box, value?: number) =>
    value === undefined ? fake.u32(program.box[name]) : (fake.w32(program.box[name], value), value);
  const jumps = program.link(0).map(({ bytes }) => new Uint32Array(bytes.slice().buffer)[2]);
  return { fake, program, run, box, pump: target(program.loop), gains: target(program.gains), send: jumps[0], sendTo: jumps[1] };
}

describe('la cola de salida', () => {
  test('guarda cada mensaje con su destino, y la vacía el juego cuando la app lo ha leído', () => {
    const g = game();
    g.fake.put(0x022d0000, [1, 2, 3, 4, 5]);
    expect(g.run(g.send, [7, 0x101, 5, 0x022d0000])).toBe(1);
    expect(g.run(g.sendTo, [7, 1, 0x103, 2], [], [0x022d0000])).toBe(1);
    const used = HEADER + 8 + HEADER + 4;
    expect(g.fake.u32(g.program.out)).toBe(used);
    expect([...g.fake.bytes(g.program.out + 4, 13)]).toEqual([TO_ALL, 0, 1, 1, 5, 0, 0, 0, 1, 2, 3, 4, 5]);
    expect([...g.fake.bytes(g.program.out + 4 + 16, 10)]).toEqual([1, 0, 3, 1, 2, 0, 0, 0, 1, 2]);
    const pump = () => g.run(g.pump, [], [[netCall.to, () => 9]]);
    pump();
    expect(g.fake.u32(g.program.out)).toBe(used);
    g.box('read', used);
    expect(pump()).toBe(9);
    expect([g.fake.u32(g.program.out), g.box('read'), g.box('beats')]).toEqual([0, 0, 2]);
  });

  test('si no cabe, dice que no y no escribe nada', () => {
    const g = game();
    g.fake.w32(g.program.out, QUEUE_SIZE - 20);
    const next = g.fake.u32(g.program.in);
    expect(g.run(g.send, [7, 0x101, 64, 0x022d0000])).toBe(0);
    expect([g.fake.u32(g.program.out), g.fake.u32(g.program.in)]).toEqual([QUEUE_SIZE - 20, next]);
  });
});

describe('el bucle principal', () => {
  test('hace la llamada pedida, con sus ocho datos, y deja lo que contesta', () => {
    const g = game();
    for (let i = 0; i < 8; i++) g.box(`a${i}` as 'a0', i + 1);
    g.box('func', 0x02011111);
    let got: number[] = [];
    g.run(
      g.pump,
      [],
      [
        [netCall.to, () => 0],
        [0x02011110, (r) => ((got = [...r.slice(0, 4), ...[0, 4, 8, 12].map((o) => g.fake.u32(r[13] + o))]), 77)],
      ],
    );
    expect(got).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    expect([g.box('func'), g.box('result')]).toEqual([0, 77]);
  });

  test('entrega cada paquete a quien atiende su orden, en su sitio o donde diga el juego', () => {
    const g = game();
    const [plain, big, where] = [0x021d0000, 0x021d0100, 0x021d0200];
    g.fake.w32(DUO_CODE.orders + 8, plain | 1);
    g.fake.w32(DUO_CODE.orders + 16, big | 1);
    g.fake.w32(DUO_CODE.orders + 20, where | 1);
    const packet = (from: number, order: number, data: number[]) => [
      from,
      0,
      order & 0xff,
      order >> 8,
      data.length,
      0,
      0,
      0,
      ...data,
      ...new Array((4 - (data.length % 4)) % 4).fill(0),
    ];
    const all = [...packet(1, FIRST_ORDER + 1, [9, 8, 7]), ...packet(0, FIRST_ORDER + 2, [6, 5])];
    g.fake.put(g.program.in + 4, all);
    g.fake.w32(g.program.in, all.length);
    const seen: unknown[] = [];
    const take =
      (name: string): Call =>
      (r) =>
        void seen.push([name, r[0], r[1], [...g.fake.bytes(r[2], r[1])], g.fake.u32(r[13])]);
    g.run(
      g.pump,
      [],
      [
        [netCall.to, () => 0],
        [plain, take('plain')],
        [big, take('big')],
        [where, (r) => (seen.push(['where', r[0], r[2]]), 0x022e0000)],
      ],
    );
    expect(seen).toEqual([
      ['plain', 1, 3, [9, 8, 7], g.program.handle],
      ['where', 0, 2],
      ['big', 0, 2, [6, 5], g.program.handle],
    ]);
    expect(g.fake.bytes(0x022e0000, 2)).toEqual(Uint8Array.of(6, 5));
    expect(g.fake.u32(g.program.in)).toBe(0);
  });
});

describe('el evento de un combate de entrenador', () => {
  const start = (step = 0) => {
    const g = game();
    g.fake.w32(EVENT + 4, g.program.event);
    g.fake.w32(STEP, step);
    g.fake.w32(DATA + 8, SETUP);
    const calls: number[][] = [];
    const freed: number[] = [];
    const run = (result = 0) =>
      g.run(
        g.program.event,
        [EVENT, STEP, DATA],
        [
          [event.func, (r) => (calls.push([r[0], r[1], r[2]]), result)],
          [DUO_CODE.freeSetup, (r) => void freed.push(r[0])],
        ],
      );
    return { ...g, run, calls, freed, func: () => g.fake.u32(EVENT + 4) };
  };

  test('sin nadie a quien preguntar, sigue el del juego', () => {
    const g = start();
    g.run();
    expect([g.calls, g.func(), g.box('phase')]).toEqual([[[EVENT, STEP, DATA]], event.func, PHASE.idle]);
  });

  test('armado, espera; y a solas, sigue el del juego', () => {
    const g = start();
    g.box('armed', 1);
    expect([g.run(), g.run()]).toEqual([0, 0]);
    expect([g.calls, g.box('phase'), g.box('event'), g.box('setup'), g.box('data'), g.func()]).toEqual([[], PHASE.held, EVENT, SETUP, DATA, g.program.event]);
    g.box('phase', PHASE.alone);
    g.run();
    expect([g.calls.length, g.func(), g.box('phase')]).toEqual([1, event.func, PHASE.idle]);
  });

  test('el retenido no es el de un salvaje', () => {
    const g = start();
    g.box('armed', 1);
    g.box('wild', 1);
    g.run();
    expect(g.box('wild')).toBe(0);
  });

  test('si la app no contesta, se suelta solo', () => {
    const g = start();
    g.box('armed', 1);
    for (let i = 0; i <= PATIENCE; i++) g.run();
    expect(g.calls).toEqual([]);
    g.run();
    expect([g.calls.length, g.func(), g.box('phase')]).toEqual([1, event.func, PHASE.idle]);
  });

  test('uno que ya iba por la mitad no se retiene', () => {
    const g = start(3);
    g.box('armed', 1);
    g.run();
    expect([g.calls.length, g.func()]).toEqual([1, event.func]);
  });

  test('en pareja hace lo del juego, y se para antes de las evoluciones hasta que se reparte', () => {
    const g = start();
    g.box('armed', 1);
    g.run();
    g.box('phase', PHASE.fight);
    g.run();
    expect([g.calls.length, g.box('settling')]).toEqual([1, 0]);
    g.fake.w32(STEP, EVOLVE_STEP);
    g.run();
    expect([g.calls.length, g.box('settling')]).toEqual([1, 1]);
    g.box('settled', 1);
    expect(g.run(1)).toBe(1);
    expect([g.calls.length, g.func(), g.box('phase')]).toEqual([2, g.program.event, PHASE.over]);
  });

  test('mientras el del juego sigue, el combate no ha acabado', () => {
    const g = start(1);
    g.box('event', EVENT);
    g.box('phase', PHASE.fight);
    g.run(0);
    expect(g.box('phase')).toBe(PHASE.fight);
  });

  test('el de un reto que se queda sin la app no llega a empezar: libera lo suyo y acaba', () => {
    const g = start();
    g.box('event', EVENT);
    g.box('setup', SETUP);
    g.box('versus', 1);
    g.box('patience', 1);
    g.box('phase', PHASE.held);
    expect([g.run(), g.freed]).toEqual([0, []]);
    expect([g.run(), g.freed, g.calls, g.box('phase'), g.box('versus')]).toEqual([1, [SETUP], [], PHASE.idle, 0]);
  });

  test('otro evento con lo nuestro a medias no lo toca', () => {
    const g = start();
    g.box('event', EVENT + 0x40);
    g.box('phase', PHASE.fight);
    g.run(1);
    expect([g.calls.length, g.func(), g.box('phase')]).toEqual([1, event.func, PHASE.fight]);
  });
});

describe('el evento de un salvaje', () => {
  const [OPENED, OPENED_DATA, GAME] = [0x022c0300, 0x022c0400, 0x022c0800];
  const { wild, freeSetup } = DUO_CODE;
  const start = (step = 0) => {
    const g = game();
    g.fake.w32(EVENT + 4, g.program.wild);
    g.fake.w32(STEP, step);
    g.fake.w32(DATA, GAME);
    g.fake.w32(DATA + 4, SETUP);
    g.fake.w32(GAME + 0x18, EVENT);
    const calls: number[][] = [];
    /** El del juego: en su primer paso abre el del combate. */
    const run = () =>
      g.run(
        g.program.wild,
        [EVENT, STEP, DATA],
        [
          [
            wild.func,
            (r) => {
              calls.push([r[0], r[1], r[2]]);
              if (g.fake.u32(STEP) !== 0) return 1;
              g.fake.w32(OPENED, EVENT);
              g.fake.w32(OPENED + 12, OPENED_DATA);
              g.fake.w32(GAME + 0x18, OPENED);
              g.fake.w32(STEP, 1);
              return 0;
            },
          ],
          [freeSetup, (r) => void calls.push([r[0]])],
        ],
      );
    return { ...g, run, calls, func: () => g.fake.u32(EVENT + 4) };
  };

  test('solo se retiene si la pareja está cerca, y no con lo de los entrenadores', () => {
    const g = start();
    g.box('armed', 1);
    g.run();
    expect([g.calls, g.func(), g.box('phase')]).toEqual([[[EVENT, STEP, DATA]], wild.func, PHASE.idle]);
  });

  test('armado, espera con su preparación; y a solas, sigue el del juego', () => {
    const g = start();
    g.box('armedWild', 1);
    expect([g.run(), g.run()]).toEqual([0, 0]);
    expect([g.calls, g.box('phase'), g.box('event'), g.box('setup'), g.box('data'), g.box('wild')]).toEqual([[], PHASE.held, EVENT, SETUP, DATA, 1]);
    g.box('phase', PHASE.alone);
    g.run();
    expect([g.calls.length, g.func(), g.box('phase')]).toEqual([1, wild.func, PHASE.idle]);
  });

  test('si la app no contesta, se suelta solo', () => {
    const g = start();
    g.box('armedWild', 1);
    for (let i = 0; i <= PATIENCE; i++) g.run();
    expect(g.calls).toEqual([]);
    g.run();
    expect([g.calls.length, g.func(), g.box('phase')]).toEqual([1, wild.func, PHASE.idle]);
  });

  test('en pareja, el combate que abre pasa a ser el nuestro, y el de fuera vuelve a ser del juego', () => {
    const g = start();
    g.box('armedWild', 1);
    g.run();
    g.box('phase', PHASE.fight);
    expect(g.run()).toBe(0);
    expect([g.func(), g.fake.u32(OPENED + 4), g.box('event'), g.box('data'), g.box('setup')]).toEqual([wild.func, g.program.event, OPENED, OPENED_DATA, SETUP]);
  });

  test('anulado, libera lo suyo y acaba sin combate', () => {
    const g = start();
    g.box('armedWild', 1);
    g.run();
    g.box('phase', PHASE.drop);
    expect(g.run()).toBe(1);
    expect([g.calls, g.fake.u32(STEP), g.box('phase'), g.func()]).toEqual([[[SETUP], [EVENT, STEP, DATA]], 3, PHASE.idle, wild.func]);
  });
});

describe('las capturas', () => {
  const start = () => {
    const g = game();
    const [thrown, caught, foe] = g.program.catches.map(target);
    const seen: number[][] = [];
    const { catches } = DUO_CODE;
    const note = (r: Uint32Array): number => (seen.push([r[0], r[1], r[2]]), 1);
    const run = (at: number, ...args: number[]) =>
      g.run(at, args, [
        [catches.thrown.to, note],
        [catches.caught.to, note],
        [catches.foe.to, note],
      ]);
    return { ...g, call: run, thrown, caught, foe, seen };
  };

  test('van en sus tres llamadas', () => {
    expect(game().program.catches.map((p) => p.address)).toEqual(Object.values(DUO_CODE.catches).map((c) => c.at));
  });

  test('apuntan quién lanza y a quién se captura, y sigue lo del juego', () => {
    const g = start();
    g.call(g.thrown, 7, 2, 4);
    g.call(g.caught, 7, 3);
    expect([g.box('thrower'), g.box('caught')]).toEqual([2 | (4 << 8), 3]);
    expect(g.seen.map((s) => s.slice(0, 2))).toEqual([
      [7, 2],
      [7, 3],
    ]);
    expect(g.seen[0][2]).toBe(4);
  });

  test('en el juego del compañero, lanzarla no gasta nada', () => {
    const g = start();
    expect(g.program.unspent.address).toBe(DUO_CODE.catches.thrown.at);
    g.call(target(g.program.unspent), 7, 2, 4);
    expect([g.seen, g.box('thrower')]).toEqual([[], 0]);
  });

  test('el equipo que se guarda es el del capturado', () => {
    const g = start();
    expect(g.call(g.foe, 7, 0, 0)).toBe(1);
    g.box('caught', 1);
    expect(g.call(g.foe, 7, 0, 0)).toBe(1);
    expect(g.seen).toEqual([
      [7, 0, 0],
      [7, 0, 0],
    ]);
    g.box('caught', 3);
    expect(g.call(g.foe, 7, 0, 0)).toBe(3);
    expect(g.seen).toHaveLength(2);
  });
});

describe('la experiencia', () => {
  const [CTX, MAIN, FALLEN, TEAMS] = [0x022a0000, 0x02290000, 0x02280000, 0x02270000];
  const [MINE, THEIRS] = [0x02260000, 0x02260100];
  /** El equipo de ese lado en el combate: cada puesto, un Pokémon con su puesto en el equipo, que cuenta seis por lado. */
  const teamAt = (who: number) => TEAMS + who * 0x40;
  const MONS = 0x02250000;
  const start = (side = 1) => {
    const g = game();
    g.fake.w32(CTX + 4, MAIN);
    g.fake.w32(CTX + 8, TEAMS);
    g.fake.w32(MAIN + 0xc0, MINE);
    g.fake.w32(SETUP + 0x3c, THEIRS);
    g.box('setup', SETUP);
    g.box('share0', 5);
    g.box('cap0', 14);
    g.box('share2', 6);
    g.box('cap2', 20);
    g.box('phase', PHASE.fight);
    /** Quién está en cada sitio del campo, por su puesto en el equipo. */
    const field = (who: number, slots: number[]) =>
      Array.from({ length: 6 }, (_, i) => {
        const mon = MONS + (who * 6 + i) * 0x40;
        g.fake.w32(teamAt(who) + i * 4, i < slots.length ? mon : 0);
        if (i < slots.length) g.fake.put(mon + 0x19, [who * 6 + slots[i]]);
      });
    field(0, [0, 1, 2, 3, 4, 5]);
    field(2, [0, 1]);
    const asked: number[][] = [];
    const run = () =>
      g.run(
        g.gains,
        [CTX, FALLEN],
        [
          [giveExp.to, () => 55],
          [DUO_CODE.idOfMon, () => 12],
          [DUO_CODE.sideOf, (r) => (expect(r[0]).toBe(12), side)],
          [DUO_CODE.teamOf, (r) => (expect(r[0]).toBe(TEAMS), teamAt(r[1]))],
          [
            DUO_CODE.count,
            (r) => {
              const who = (r[1] - TEAMS) / 0x40;
              asked.push([who, r[2], g.fake.u32(MAIN + 0xc0), g.fake.u32(EXP), g.fake.u32(EXP + 4)]);
              for (let i = 0; i < 18; i++) g.fake.w32(r[3] + i * 4, who * 100 + i);
              r.fill(0xdeadbeef, 0, 4);
            },
          ],
        ],
      );
    return { ...g, run, asked, field };
  };

  test('cuenta la de los dos, cada uno con su ficha, su reparto y su tope, y no da ninguna', () => {
    const g = start();
    expect(g.run()).toBe(0);
    expect(g.asked).toEqual([
      [0, FALLEN, MINE, 5, 14],
      [2, FALLEN, THEIRS, 6, 20],
    ]);
    expect(g.box('logged')).toBe(2);
    expect([0, 4, 64].map((o) => g.fake.u32(g.program.log + o))).toEqual([0, 0, 15]);
    expect([0, 4, 64].map((o) => g.fake.u32(g.program.log + LOG_ENTRY + o))).toEqual([2, 200, 215]);
    expect([g.fake.u32(MAIN + 0xc0), g.fake.u32(EXP), g.fake.u32(EXP + 4)]).toEqual([MINE, 5, 14]);
  });

  test('apunta de quién es cada fila, que cambia de sitio al salir otro', () => {
    const g = start();
    g.run();
    g.field(2, [1, 0]);
    g.run();
    const whose = (entry: number) => Array.from({ length: 6 }, (_, row) => g.fake.bytes(g.program.log + entry * LOG_ENTRY + 4 + row * ROW + ROW_SLOT, 1)[0]);
    expect([whose(0), whose(1).slice(0, 2), whose(3).slice(0, 2)]).toEqual([
      [0, 1, 2, 3, 4, 5],
      [12, 13],
      [13, 12],
    ]);
  });

  test('un caído de este lado no da nada, y con el sitio lleno no se escribe fuera', () => {
    const own = start(0);
    expect([own.run(), own.box('logged')]).toEqual([0, 0]);
    const full = start();
    full.box('logged', LOG_MAX);
    full.run();
    expect([full.box('logged'), full.fake.u32(full.program.log + LOG_MAX * LOG_ENTRY)]).toEqual([LOG_MAX, 0]);
  });

  describe('en un reto', () => {
    const versus = (fallen: 0 | 1) => {
      const g = start(fallen);
      g.fake.w32(SETUP + 0x38, THEIRS);
      g.box('versus', 1);
      g.field(1, [1, 0]);
      return g;
    };

    test('la gana quien ha tirado al caído, con su ficha, su reparto y su tope', () => {
      const [mine, theirs] = [versus(1), versus(0)];
      expect([mine.run(), theirs.run()]).toEqual([0, 0]);
      expect(mine.asked).toEqual([[0, FALLEN, MINE, 5, 14]]);
      expect(theirs.asked).toEqual([[1, FALLEN, THEIRS, 6, 20]]);
      expect([mine.box('logged'), theirs.box('logged')]).toEqual([1, 1]);
      expect([0, 4].map((o) => theirs.fake.u32(theirs.program.log + o))).toEqual([1, 100]);
      expect([0, 1].map((row) => theirs.fake.bytes(theirs.program.log + 4 + row * ROW + ROW_SLOT, 1)[0])).toEqual([7, 6]);
      for (const g of [mine, theirs]) expect([g.fake.u32(MAIN + 0xc0), g.fake.u32(EXP), g.fake.u32(EXP + 4)]).toEqual([MINE, 5, 14]);
    });
  });

  test('fuera de un combate en pareja, la da el juego', () => {
    const g = start();
    g.box('phase', PHASE.idle);
    expect([g.run(), g.box('logged')]).toEqual([55, 0]);
  });
});

test('en un reto, el juego da experiencia, y como la de un entrenador', () => {
  const { program } = game();
  // movs r0, #1; nop
  expect(program.versusExp).toEqual(
    [DUO_CODE.expChecks.allowed, DUO_CODE.expChecks.trainer].map((address) => ({ address, bytes: Uint8Array.of(0x01, 0x20, 0xc0, 0x46) })),
  );
});

test('contra un entrenador solo, su participante se crea para mover dos puestos, con los demás datos como venían', () => {
  const g = game();
  const [maker, seats] = g.program.bothSeats;
  expect([maker.address, seats]).toEqual([DUO_CODE.foeMaker.at, { address: DUO_CODE.foeMaker.seats, bytes: Uint8Array.of(0x02, 0x23) }]); // movs r3, #2
  let got: number[] = [];
  const made = g.run(
    target(maker),
    [11, 12, 13, 14],
    [[DUO_CODE.foeMaker.to, (r) => ((got = [...r.slice(0, 4), r[13], ...[0, 4, 8, 12].map((o) => g.fake.u32(r[13] + o))]), 77)]],
    [1, 1, 1, 9],
  );
  expect(got).toEqual([11, 12, 13, 14, STACK, 1, 2, 1, 9]);
  expect(made).toBe(77);
});

test('nada se pisa dentro del bloque', () => {
  const { program } = game();
  const last = program.pieces[1];
  expect(last.address + last.bytes.length).toBeLessThanOrEqual(BASE + BLOCK_SIZE);
  const spots = [
    program.box.versus + 4,
    program.handle,
    program.handle + 0x200,
    program.slots,
    program.slots + 0x40,
    program.log,
    program.log + LOG_MAX * LOG_ENTRY,
    program.out,
    program.out + 4 + QUEUE_SIZE,
    program.in,
    program.in + 4 + QUEUE_SIZE,
    last.address,
  ];
  expect(spots).toEqual([...spots].sort((a, b) => a - b));
});
