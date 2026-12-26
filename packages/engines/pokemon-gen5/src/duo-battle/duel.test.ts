import type { DuoPacket } from '@ss-link/family-pokemon';
import { beforeEach, describe, expect, test } from 'vitest';
import { DuoGame, mon } from '../test/duo-game';
import { DUO_CODE as C } from '../test/fake-duo';
import { boxAt } from './program';
import { syncPacket } from './wire';

let a: DuoGame;
let b: DuoGame;
let flying: DuoPacket[];

/** Los dos juegos avanzan a la vez; lo que manda cada uno llega a los dos, en el mismo orden, en el siguiente fotograma. */
const run = (frames: number) => {
  for (let i = 0; i < frames; i++) {
    const now = flying;
    flying = [...a.frame(now), ...b.frame(now)];
  }
};
const ready = async (game: DuoGame) => {
  game.duel.expect(true);
  for (let i = 0; i < 8; i++) await Promise.resolve();
  game.frame();
};
/** B acepta el reto de A y los dos llegan al combate. */
const together = (...trainers: [number, number?]) => {
  a.challenge(...trainers);
  run(2);
  b.duel.join(a.duel.challenge()!);
  a.duel.fightTogether();
  run(60);
};

beforeEach(async () => {
  flying = [];
  a = new DuoGame([mon(1, 10), mon(2, 5)], { share: 0x8000, cap: 14 });
  b = new DuoGame([mon(3, 8)], { share: 0, cap: 20 });
  await ready(a);
  await ready(b);
});

test('un entrenador reta: el combate espera, con quién es', () => {
  expect(a.duel.available()).toBe(true);
  expect(a.duel.fighterLevel()).toBe(10);
  a.challenge(3, 4);
  a.frame();
  expect(a.duel.phase()).toBe('challenged');
  expect(a.duel.challenge()).toEqual({ trainers: [3, 4], names: ['T3', 'T4'] });
  a.duel.fightAlone();
  expect(a.box('phase')).toBe(2);
  expect(a.duel.phase()).toBe('busy');
});

test('los triples y los rotatorios siguen a solas', () => {
  a.challenge(2, 0, 2);
  a.frame();
  expect(a.duel.challenge()).toBeNull();
  expect(a.box('phase')).toBe(2);
});

test('sin pareja no se retiene nada', () => {
  a.duel.expect(false);
  a.frame();
  expect(a.box('armed')).toBe(0);
  a.duel.expect(true);
  a.now += 1000;
  a.frame();
  expect(a.box('armed')).toBe(1);
});

test('un estado de mitad de un combate que ya no se lleva no impide retener el siguiente', () => {
  a.set('phase', 4);
  a.frame();
  expect(a.box('phase')).toBe(0);
});

describe('juntos', () => {
  test('al perder, el evento del compañero pasa a ser el de volver al Centro: el combate ya ha acabado', () => {
    together(3, 4);
    b.whitesOut = true;
    a.finish(2);
    b.finish(2);
    run(20);
    expect([b.busy, b.duel.phase(), b.duel.outcome()?.result, b.box('phase')]).toEqual([true, 'idle', 'lost', 0]);
  });

  test('la escena que sigue hablando puede traer otro combate, y también se retiene', () => {
    together(3, 4);
    a.talks = true;
    a.finish(1);
    b.finish(1);
    run(20);
    expect([a.duel.phase(), a.duel.outcome()?.result, b.duel.phase(), b.duel.outcome()?.result]).toEqual(['idle', 'won', 'idle', 'won']);
    expect([a.busy, a.box('armed'), a.box('phase')]).toEqual([true, 1, 0]);
    a.challenge(2);
    run(2);
    expect(a.duel.challenge()?.trainers).toEqual([2]);
  });

  test('cada juego hace el mismo combate, desde su lado, con el escenario del retado', () => {
    together(3, 4);
    expect([a.duel.phase(), b.duel.phase()]).toEqual(['fighting', 'fighting']);
    expect([a, b].map((g) => g.calls.find((c) => c.func === C.fillDuo)!.args.slice(4, 7))).toEqual([[0, 3, 4], [2, 3, 4]]);
    expect(b.setup(0x08)).toBe(a.setup(0x08));
    expect(b.setup(0x18)).toBe(a.setup(0x18));
    for (const g of [a, b]) expect([g.box('share0'), g.box('cap0'), g.box('share2'), g.box('cap2')]).toEqual([0x8000, 14, 0, 20]);
    expect(a.pairs.at(-1)).toBe(true);
  });

  describe('contra un entrenador solo', () => {
    const turn = { from: 0, type: 0, data: new Uint8Array(4) };

    test('los dos puestos de enfrente son suyos, con su equipo entero', () => {
      together(2);
      for (const g of [a, b]) {
        g.loadBattle();
        g.frame([turn]);
        expect(g.seats()).toEqual([0, 1, 2, 1, 3, 1]);
        expect(g.side(1).map((m) => m.level)).toEqual([11, 12, 13]);
        expect(g.fake.u32(g.base + 0x800 + 4 + 0x2000 + 4)).toBeGreaterThan(0); // y ya le llega lo del otro
      }
    });

    test('mientras el juego no haya repartido los puestos, no se le entrega nada', () => {
      together(2);
      a.loadBattle();
      a.fake.put(0x02265000 + 0x428, [0, 0, 0, 0]);
      a.frame([turn]);
      expect(a.fake.u32(a.base + 0x800 + 4 + 0x2000 + 4)).toBe(0);
    });

    test('si solo lleva un Pokémon, se le presta otro parecido', () => {
      together(1);
      for (const g of [a, b]) {
        expect(g.side(1).map((m) => m.species)).toEqual([504, 519]);
        expect(g.fake.u32(g.setup(0x48 + 4))).toBe(1);
      }
    });
  });

  test('contra dos, cada uno lleva su puesto', () => {
    together(3, 4);
    a.loadBattle();
    a.frame([{ from: 0, type: 0, data: new Uint8Array(4) }]);
    expect(a.seats()).toEqual([0, 1, 2, 3, 4, 2]);
  });

  test('al ganar, cada uno cobra lo suyo y acaba con su equipo', () => {
    together(3, 4);
    a.finish(1, [[0, 0, 400, [0, 2]], [2, 0, 250]]);
    b.finish(2);
    run(80);
    expect(a.duel.outcome()).toEqual({ result: 'won', trainers: [3, 4], names: ['T3', 'T4'], prize: 500, levels: [{ name: 'M1', level: 11 }], exp: [{ name: 'M1', exp: 400, level: 11 }] });
    expect(b.duel.outcome()).toMatchObject({ result: 'won', prize: 500, exp: [{ name: 'M3', exp: 250, level: 9 }] });
    expect(a.saved().map((m) => [m.pid, m.level])).toEqual([[1, 11], [2, 5]]);
    expect(Object.values(a.saved()[0].evs)).toEqual([0, 2, 0, 0, 0, 0]);
    expect(b.saved().map((m) => [m.pid, m.level])).toEqual([[3, 9]]);
    expect([a.duel.phase(), b.duel.phase()]).toEqual(['idle', 'idle']);
    expect([a.pairs.at(-1), b.pairs.at(-1)]).toEqual([false, false]);
    expect(a.duel.outcome()).toBeNull();
  });

  test('nadie pasa de su tope, aunque el del otro sea mayor', () => {
    together(3, 4);
    a.finish(1, [[0, 0, 50_000], [2, 0, 50_000]]);
    b.finish(1);
    run(200);
    expect([a.saved()[0].level, b.saved()[0].level]).toEqual([14, 20]);
  });

  test('al perder no se cobra: también el compañero pierde dinero', () => {
    together(3, 4);
    a.finish(2);
    b.finish(1);
    run(40);
    expect([a.duel.outcome(), b.duel.outcome()]).toMatchObject([{ result: 'lost', prize: 0 }, { result: 'lost', prize: 0 }]);
    expect(b.setup(0x8c)).toBe(2);
    expect(b.setup(0x88) | 0).toBe(-8 * 16); // su más fuerte, y una medalla
  });

  test('si se gana sin nadie en pie, el primero vuelve con 1 PS', () => {
    a.party(0x0221bb6c + 0x18e00, [mon(1, 10, { hp: 0 }), mon(2, 5, { hp: 20 })]);
    together(3, 4);
    a.party(a.setup(0x24), [mon(1, 10, { hp: 0 }), mon(2, 5, { hp: 0 })]);
    a.finish(1);
    b.finish(1);
    run(40);
    expect(a.saved().map((m) => m.hp)).toEqual([1, 0]);
  });

  test('el movimiento que no le cabe lo decide el jugador, con el mapa libre', () => {
    b.learns = { 9: 52 };
    together(3, 4);
    a.finish(1, [[2, 0, 250]]);
    b.finish(1);
    run(80);
    expect(b.duel.moves()).toMatchObject([{ pid: 3, name: 'M3', move: 52 }]);
    b.duel.learn(3, 52, 2);
    run(5);
    expect(b.duel.moves()).toEqual([]);
    expect(b.calls.at(-1)).toMatchObject({ func: C.setMove, args: [0x0221bb6c + 0x18e00 + 8, 52, 2, 0, 0, 0, 0, 0] });
  });
});

describe('los puntos en los que un juego espera al otro', () => {
  test('vale en cuanto han llegado los dos, aunque en el mismo mensaje venga ya el siguiente', () => {
    together(3, 4);
    const at = (game: DuoGame) => game.fake.bytes(game.base + 0x80 + 0x44, 1)[0];
    b.frame([syncPacket(0, 1)]);
    expect(at(b)).toBe(0);
    b.frame([syncPacket(1, 1), syncPacket(0, 2)]);
    expect(at(b)).toBe(1);
    b.frame([syncPacket(1, 2)]);
    expect(at(b)).toBe(2);
  });
});

describe('si el otro se va', () => {
  test('a mitad: el retado vuelve a tener su combate y lo pelea a solas; el compañero, a su mapa', () => {
    together(3, 4);
    a.duel.partnerGone();
    b.duel.partnerGone();
    expect(a.duel.outcome()).toMatchObject({ result: 'void' });
    expect(b.duel.outcome()).toMatchObject({ result: 'void' });
    expect([a.box('phase'), b.box('phase')]).toEqual([2, 0]);
    expect([a.duel.phase(), b.duel.phase()]).toEqual(['busy', 'idle']);
    expect(b.saved().map((m) => m.pid)).toEqual([3]);
    expect(a.duel.alone()).toBe(false);
  });

  test('con el combate ya decidido no cambia nada: el que queda cobra', () => {
    together(3, 4);
    a.finish(1, [[0, 0, 400]]);
    run(1);
    a.duel.partnerGone();
    for (let i = 0; i < 40; i++) a.frame();
    expect(a.duel.outcome()).toMatchObject({ result: 'won', prize: 500 });
  });

  test('si nunca llega a saludar, el retado no espera siempre', () => {
    a.challenge(3, 4);
    a.frame();
    a.duel.fightTogether();
    a.frame();
    a.now += 61_000;
    a.set('beats', 999);
    a.frame();
    expect(a.duel.outcome()).toMatchObject({ result: 'void' });
    expect(a.box('phase')).toBe(2);
  });

  test('lo que manda y no es del juego no llega: se deja de jugar con él', () => {
    together(3, 4);
    a.frame([{ from: 1, type: 0x99, data: new Uint8Array(3) }]);
    expect(a.duel.outcome()).toMatchObject({ result: 'void' });
  });
});

describe('quien se une', () => {
  test('no entra con un entrenador que no existe', () => {
    for (const trainers of [[], [99], [0], [3, 4, 5]]) {
      b.duel.join({ trainers, names: [] });
      expect(b.duel.phase()).toBe('idle');
    }
  });

  test('no manda nada hasta el fotograma siguiente a decir que lucha: quien lleva los paquetes lo mira entonces', () => {
    b.duel.join({ trainers: [3, 4], names: [] });
    let sent = b.frame();
    for (let i = 0; i < 60 && b.duel.phase() !== 'fighting'; i++) sent = b.frame();
    expect(b.duel.phase()).toBe('fighting');
    expect(sent).toEqual([]);
    expect(b.frame()).toHaveLength(1);
  });

  test('espera a que su mapa quede libre, y puede arrepentirse', () => {
    b.busy = true;
    b.duel.join({ trainers: [3, 4], names: [] });
    for (let i = 0; i < 10; i++) b.frame();
    expect(b.calls).toEqual([]);
    b.duel.cancel();
    expect(b.duel.phase()).toBe('idle');
  });
});

describe('el código dentro del juego', () => {
  test('un estado de antes de ponerlo lo quita: el combate no vale, y se vuelve a poner', () => {
    together(3, 4);
    a.fake.put(a.base, new Uint8Array(0x4e00));
    a.busy = false;
    a.frame();
    expect(a.duel.outcome()).toMatchObject({ result: 'void' });
    a.frame();
    expect(a.fake.u32(a.base)).not.toBe(0);
  });

  test('si en su sitio hay algo que no es nuestro, no se pisa', async () => {
    const other = new DuoGame([mon(1, 10)]);
    other.fake.put(other.base + 0x100, [7]);
    await ready(other);
    other.frame();
    expect(other.fake.u32(other.base)).toBe(0);
    expect(other.fake.u32(other.base + boxAt('armed'))).toBe(0);
  });
});
