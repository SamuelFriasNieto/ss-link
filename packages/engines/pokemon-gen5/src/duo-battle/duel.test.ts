import type { DuoPacket } from '@ss-link/family-pokemon';
import { beforeEach, describe, expect, test } from 'vitest';
import { BAG, DuoGame, mon } from '../test/duo-game';
import { DUO_CODE as C } from '../test/fake-duo';
import { boxAt, PHASE } from './program';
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
    expect([a, b].map((g) => g.calls.find((c) => c.func === C.fillDuo)!.args.slice(4, 7))).toEqual([
      [0, 3, 4],
      [2, 3, 4],
    ]);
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

    test('quien decide lo crea para mover los dos puestos, y en los dos juegos el equipo que sobra va vacío', () => {
      together(2);
      for (const g of [a, b]) {
        g.loadBattle();
        g.frame([turn]);
        expect(g.side(3)).toEqual([]);
      }
      const maker = (g: DuoGame) => [C.foeMaker.at, C.foeMaker.seats].map((at) => g.fake.u32(at & ~3) !== 0);
      expect([maker(a), maker(b)]).toEqual([
        [true, true],
        [false, false],
      ]);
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

  test.each([
    ['uno con un Pokémon', [1]],
    ['uno', [2]],
    ['dos', [3, 4]],
  ] as [string, [number, number?]][])('contra %s, el juego sabe que sus Pokémon son compañeros', (_, trainers) => {
    together(...trainers);
    for (const g of [a, b]) expect([1, 3].map((i) => g.fake.u32(g.setup(0x48 + i * 4) + 8))).toEqual([0x87, 0x87]);
  });

  test('contra dos, cada uno lleva su puesto', () => {
    together(3, 4);
    a.loadBattle();
    a.frame([{ from: 0, type: 0, data: new Uint8Array(4) }]);
    expect(a.seats()).toEqual([0, 1, 2, 3, 4, 2]);
    expect(a.side(3).map((m) => m.level)).toEqual([8, 8]);
    expect([C.foeMaker.at, C.foeMaker.seats].map((at) => a.fake.u32(at))).toEqual([0, 0]);
  });

  test('al ganar, cada uno cobra lo suyo y acaba con su equipo', () => {
    together(3, 4);
    a.finish(1, [
      [0, 0, 400, [0, 2]],
      [2, 0, 250],
    ]);
    b.finish(2);
    run(80);
    expect(a.duel.outcome()).toEqual({
      result: 'won',
      trainers: [3, 4],
      names: ['T3', 'T4'],
      prize: 500,
      levels: [{ name: 'M1', level: 11 }],
      exp: [{ name: 'M1', exp: 400, level: 11 }],
    });
    expect(b.duel.outcome()).toMatchObject({ result: 'won', prize: 500, exp: [{ name: 'M3', exp: 250, level: 9 }] });
    expect(a.saved().map((m) => [m.pid, m.level])).toEqual([
      [1, 11],
      [2, 5],
    ]);
    expect(Object.values(a.saved()[0].evs)).toEqual([0, 2, 0, 0, 0, 0]);
    expect(b.saved().map((m) => [m.pid, m.level])).toEqual([[3, 9]]);
    expect([a.duel.phase(), b.duel.phase()]).toEqual(['idle', 'idle']);
    expect([a.pairs.at(-1), b.pairs.at(-1)]).toEqual([false, false]);
    expect(a.duel.outcome()).toBeNull();
  });

  test('el compañero espera lo suyo aunque el juego del retado tarde minutos en acabar', () => {
    together(3, 4);
    b.finish(1);
    run(10);
    b.now += 120_000;
    run(10);
    a.finish(1, [[2, 0, 250]]);
    run(80);
    expect(b.duel.outcome()).toMatchObject({ result: 'won', exp: [{ name: 'M3', exp: 250, level: 9 }] });
  });

  test('nadie pasa de su tope, aunque el del otro sea mayor', () => {
    together(3, 4);
    a.finish(1, [
      [0, 0, 50_000],
      [2, 0, 50_000],
    ]);
    b.finish(1);
    run(200);
    expect([a.saved()[0].level, b.saved()[0].level]).toEqual([14, 20]);
  });

  test('al perder no se cobra: también el compañero pierde dinero', () => {
    together(3, 4);
    a.finish(2);
    b.finish(1);
    run(40);
    expect([a.duel.outcome(), b.duel.outcome()]).toMatchObject([
      { result: 'lost', prize: 0 },
      { result: 'lost', prize: 0 },
    ]);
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
    // El juego lo tiene a medio descifrar: el PID sigue, lo demás no cuadra.
    b.fake.put(0x0221bb6c + 0x18e00 + 8 + 8, new Uint8Array(32));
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

describe('la dificultad (ADR 0047)', () => {
  const hard = { difficulty: 'Hard', bosses: 2, trainers: null } as const;
  const levels = (game: DuoGame, side = 1) => game.side(side).map((m) => [m.species, m.level]);
  const agree = (settings: Parameters<DuoGame['duel']['fightTogether']>[0], ...trainers: [number, number?]) => {
    a.challenge(...trainers);
    run(2);
    b.duel.join(a.duel.challenge()!);
    a.duel.fightTogether(settings, b.duel.fighterLevel());
    run(90);
  };

  test('juntos, el jefe del retado gana Pokémon y todos suben al nivel de la pareja', () => {
    agree(hard, 64);
    // El más alto de cada uno: 10 y 8. El menor, más 2.
    expect(levels(a)).toEqual([
      [509, 10],
      [519, 10],
      [534, 10],
    ]);
    // El suyo conserva sus movimientos; los de más llevan los de su nivel nuevo.
    expect(a.side(1).map((m) => m.moves[0]?.id === 1)).toEqual([false, true, true]);
    expect([a.duel.phase(), b.duel.phase()]).toEqual(['fighting', 'fighting']);
  });

  test('el premio es el del juego, aunque los rivales suban', () => {
    agree(hard, 64);
    a.basePrize = 900;
    for (const g of [a, b]) g.loadBattle();
    run(4);
    expect([a.prize(), b.prize()]).toEqual([500, 500]);
  });

  test('un entrenador corriente no gana ninguno, y sigue su propio ajuste', () => {
    agree({ difficulty: 'Harder', bosses: null, trainers: 4 }, 3, 4);
    expect([levels(a, 1), levels(a, 3)]).toEqual([
      [
        [504, 12],
        [505, 12],
      ],
      [
        [504, 12],
        [505, 12],
      ],
    ]);
  });

  test('a nadie se le baja, y sin el nivel del otro no se igualan', () => {
    a.challenge(2);
    run(2);
    b.duel.join(a.duel.challenge()!);
    a.duel.fightTogether({ difficulty: 'Normal', bosses: null, trainers: 5 });
    run(90);
    expect(levels(a).map(([, level]) => level)).toEqual([11, 12, 13]);
  });

  describe('a solas', () => {
    beforeEach(() => {
      a.duel.expect(false);
      a.duel.soloSettings(hard);
      a.now += 1000;
      a.frame();
    });
    const alone = () => {
      a.duel.fightAlone();
      for (let i = 0; i < 60; i++) a.frame();
    };

    test('también se retiene sin pareja, y sigue el combate del juego con el equipo cambiado', () => {
      expect(a.box('armed')).toBe(1);
      a.challenge(64);
      a.frame();
      a.duel.fightAlone();
      a.frame();
      expect(a.duel.phase()).toBe('fighting');
      for (let i = 0; i < 60; i++) a.frame();
      expect(levels(a)).toEqual([
        [509, 12],
        [519, 12],
        [534, 12],
      ]);
      expect([a.box('phase'), a.duel.phase(), a.duel.outcome()]).toEqual([2, 'busy', null]);
    });

    test('con los ajustes del juego no se retiene', () => {
      a.duel.soloSettings({ difficulty: 'Normal', bosses: null, trainers: null });
      a.frame();
      expect(a.box('armed')).toBe(0);
    });

    test('con acompañante, el combate se queda como en el juego', () => {
      a.challenge(64);
      a.companion();
      a.frame();
      alone();
      expect([levels(a), a.box('phase')]).toEqual([[[509, 7]], 2]);
    });

    test('si algo falla, el equipo vuelve a estar como estaba', () => {
      a.challenge(64);
      a.frame();
      a.stuck = C.levelExp;
      alone();
      a.now += 20_000;
      a.frame();
      expect([levels(a), a.box('phase')]).toEqual([[[509, 7]], 2]);
    });
  });

  test('si el compañero se va a mitad, el combate que se pelea a solas lleva los ajustes de a solas', () => {
    a.duel.soloSettings({ difficulty: 'Normal', bosses: 5, trainers: null });
    agree(hard, 64);
    a.duel.partnerGone();
    expect(a.duel.outcome()?.result).toBe('void');
    for (let i = 0; i < 60; i++) a.frame();
    expect(levels(a)).toEqual([[509, 15]]);
    expect(a.box('phase')).toBe(2);
  });

  test('los que el juego deja perder se pelean a solas', () => {
    a.challenge(64);
    a.fake.w32(a.box('data') + 0x18, 1);
    a.frame();
    expect([a.duel.challenge(), a.box('phase')]).toEqual([null, 2]);
  });
});

describe('los dos ante el mismo miembro de la Liga (ADR 0057)', () => {
  const beside = () => {
    a.challenge(228);
    b.challenge(563);
    run(2);
    const lead = a.duel.challenge()!;
    a.duel.fightTogether(); // lo que llega antes a un juego que aún no lucha se pierde: en la app, espera a que este esté listo
    b.duel.fightBeside(lead);
    run(60);
  };

  test('el reto dice quién es, y si la partida ya la ha ganado', () => {
    b.at(140, [2400]);
    a.challenge(228);
    b.challenge(563);
    run(1);
    expect(a.duel.challenge()).toEqual({ trainers: [228], names: ['T228'], seat: 'league-shauntal' });
    expect(b.duel.challenge()).toEqual({ trainers: [563], names: ['T563'], seat: 'league-shauntal', cleared: true });
  });

  test('los que quedan por delante salen de la partida', () => {
    expect(a.duel.ahead()).toEqual([]);
    a.at(140, [2410, 2411, 2412], { 0x40b6: 5 });
    expect(a.duel.ahead()).toEqual(['league-shauntal', 'league-ghetsis']);
  });

  test('el compañero lucha desde su propio combate, contra los del retado, y lo que decide su guion no se toca', () => {
    beside();
    for (const game of [a, b]) {
      expect(game.duel.phase()).toBe('fighting');
      expect(game.box('phase')).toBe(3);
      expect(game.side(1).map((m) => m.level)).toEqual([48, 48]);
    }
    expect(b.calls.some((c) => c.func === C.trainerEvent)).toBe(false);
    expect(b.calls.find((c) => c.func === C.fillDuo)!.args[4]).toBe(2);
    expect(b.fake.u32(0x02260100 + 0x14)).toBe(1); // al perder decide su guion
    a.finish(1, [[2, 0, 100]]);
    b.finish(2);
    run(40);
    expect(b.setup(0x8c)).toBe(1);
    expect(b.duel.outcome()).toMatchObject({ result: 'won', trainers: [228], exp: [{ exp: 100 }] });
  });

  test('si el retado se va, antes o a mitad, su combate vuelve a como estaba y lo pelea a solas', () => {
    a.challenge(228);
    b.challenge(563);
    run(2);
    b.duel.fightBeside(a.duel.challenge()!);
    run(3);
    b.duel.partnerGone();
    b.frame();
    expect(b.box('phase')).toBe(2);
    expect(b.side(1).map((m) => m.level)).toEqual([71, 71]);
    expect(b.duel.outcome()!.result).toBe('void');
  });

  test('a mitad del combate, también', () => {
    beside();
    b.duel.partnerGone();
    b.frame();
    expect(b.box('phase')).toBe(2);
    expect(b.side(1).map((m) => m.level)).toEqual([71, 71]);
  });

  test('un combate que no se puede cargar no se acepta', () => {
    b.challenge(563);
    run(1);
    b.duel.fightBeside({ trainers: [9999], names: [''], seat: 'league-shauntal' });
    expect(b.duel.phase()).toBe('challenged');
  });
});

describe('los salvajes en pareja', () => {
  const near = async () => {
    for (const game of [a, b]) game.duel.expect(true, true);
    run(2);
  };
  beforeEach(near);
  const joined = () => {
    a.encounter(506, 6);
    run(2);
    b.duel.join(a.duel.challenge()!);
    a.duel.fightTogether();
    run(60);
    for (const game of [a, b]) game.loadBattle();
    run(3);
  };

  test('solo se retienen con la pareja cerca', () => {
    expect([a.box('armed'), a.box('armedWild')]).toEqual([1, 1]);
    a.duel.expect(true);
    a.frame();
    expect([a.box('armed'), a.box('armedWild')]).toEqual([1, 0]);
    a.duel.expect(false, true);
    a.frame();
    expect(a.box('armedWild')).toBe(0);
  });

  test('sale uno: espera, con el segundo de la tabla de la zona', () => {
    a.encounter(506, 6);
    a.frame();
    expect(a.duel.phase()).toBe('challenged');
    expect(a.duel.challenge()).toEqual({ trainers: [], names: [], wild: { species: [506, 506], transition: 3, music: 0x1211 } });
    a.duel.fightAlone();
    expect(a.box('phase')).toBe(PHASE.alone);
  });

  test('a solas, los de un guion, la hierba oscura y los que no son de la tabla', () => {
    for (const [species, more] of [
      [506, { scripted: 1 }],
      [506, { rule: 1 }],
      [641, {}],
    ] as const) {
      a.encounter(species, 6, more);
      a.frame();
      expect([a.duel.challenge(), a.box('phase')]).toEqual([null, PHASE.alone]);
      a.set('phase', 0);
    }
  });

  test('puede unirse si está libre y sin Repelente', () => {
    expect(b.duel.wildReady()).toBe(true);
    b.noWild = true;
    expect(b.duel.wildReady()).toBe(false);
    b.noWild = false;
    b.fake.put(0x0221bb6c + 0x21b31, [100]);
    expect(b.duel.wildReady()).toBe(false);
    b.fake.put(0x0221bb6c + 0x21b31, [0]);
    b.busy = true;
    expect(b.duel.wildReady()).toBe(false);
  });

  test('se anulan sin combate, y se puede entrar en los de la pareja', () => {
    a.encounter(506, 6);
    a.frame();
    a.duel.drop();
    expect([a.duel.phase(), a.dropped]).toEqual(['idle', 0]);
    run(3);
    expect([a.dropped, a.busy, a.box('phase')]).toEqual([1, false, PHASE.idle]);
  });

  test('un salvaje que no existe no se acepta', () => {
    for (const species of [[506, 9999], [506]]) b.duel.join({ trainers: [], names: [], wild: { species, transition: 0, music: 0 } });
    expect(b.duel.phase()).toBe('idle');
  });

  test('los dos llegan al mismo combate, con un salvaje en cada equipo de enfrente', () => {
    joined();
    for (const game of [a, b]) {
      expect(game.duel.phase()).toBe('fighting');
      expect([game.setup(0), game.side(1).map((m) => m.species), game.side(3).map((m) => m.species)]).toEqual([0, [506], [506]]);
      expect(game.seats()).toEqual([0, 1, 2, 3, 4, 2]);
    }
    expect([a.side(1)[0].pid, a.side(1)[0].level]).toEqual([900, 6]);
    // El segundo, con los IV y el PID al azar del juego.
    expect(
      a.calls
        .filter((c) => c.func === C.createMon)
        .at(-1)!
        .args.slice(1),
    ).toEqual([506, 6, expect.any(Number), 0, 0xffffffff, 0, 0xffffffff]);
    expect(b.calls.find((c) => c.func === C.wildEvent)!.args.slice(3, 5)).toEqual([0, 3]);
  });

  test('al ganar, cada uno cobra su experiencia; huir también es acabarlo bien', () => {
    joined();
    a.finish(
      1,
      [
        [0, 0, 100],
        [2, 0, 40],
      ],
      0,
    );
    b.finish(1, [], 0);
    run(40);
    expect(a.duel.outcome()).toMatchObject({ result: 'won', trainers: [], exp: [{ exp: 100 }] });
    expect(b.duel.outcome()).toMatchObject({ result: 'won', exp: [{ exp: 40 }] });
    joined();
    for (const game of [a, b]) game.finish(3, [], 0);
    run(40);
    expect([a, b].map((g) => [g.setup(0x8c), g.duel.outcome()!.result])).toEqual([
      [3, 'won'],
      [3, 'won'],
    ]);
  });

  test('la derrota del retado llega al compañero, que creía haber ganado', () => {
    joined();
    a.finish(0, [], 0);
    b.finish(1, [], 0);
    run(40);
    expect([a, b].map((g) => g.duel.outcome()!.result)).toEqual(['lost', 'lost']);
    expect(b.setup(0x8c)).toBe(2);
  });

  test('lo que captura el retado es suyo, y el compañero solo gana', () => {
    joined();
    a.catches(0, 3);
    a.finish(5, [], 0);
    b.finish(1, [], 0);
    run(40);
    expect([a.setup(0x8c), b.setup(0x8c)]).toEqual([5, 1]);
    expect([a.duel.outcome()!.caught, b.duel.outcome()!.caught]).toEqual([[a.side(1)[0].nickname], undefined]);
  });

  test('lo que captura el compañero acaba en su juego, y no en el del retado', () => {
    joined();
    a.catches(2, 1);
    a.finish(5, [], 0);
    b.finish(1, [], 0);
    run(40);
    expect([a.setup(0x8c), b.setup(0x8c)]).toEqual([1, 5]);
    expect(b.side(1)[0].pid).toBe(900);
    expect([a.duel.outcome()!.caught, b.duel.outcome()!.caught]).toEqual([undefined, ['M900']]);
    expect(a.box('caught')).toBe(0);
  });

  test('el resultado es el del retado, aunque la copia del compañero diga otra cosa', () => {
    for (const other of [0, 2, 5] as const) {
      joined();
      a.finish(1, [], 0);
      b.finish(other, [], 0);
      run(40);
      const { result, caught } = b.duel.outcome()!;
      expect([b.setup(0x8c), result, caught], `${other}`).toEqual([1, 'won', undefined]);
    }
  });

  const spent = (game: DuoGame) => game.calls.filter((c) => c.func === C.removeItem).map((c) => c.args.slice(0, 3));

  test('cada Ball que lanza el compañero la gasta su juego, capture o no', () => {
    joined();
    a.throws(2);
    run(5);
    expect([spent(a), spent(b), b.duel.phase()]).toEqual([[], [[BAG, 4, 1]], 'fighting']);
    a.throws(2);
    run(5);
    expect(spent(b)).toHaveLength(2);
  });

  test('la del retado la gasta el juego, y el compañero no se entera', () => {
    joined();
    a.throws(0);
    run(5);
    expect([spent(a), spent(b)]).toEqual([[], []]);
  });

  test('la que acaba el combate también se gasta, aunque el combate del compañero ya haya acabado', () => {
    joined();
    b.finish(1, [], 0);
    run(3);
    a.catches(2, 1);
    a.finish(5, [], 0);
    run(40);
    expect([spent(b), b.duel.outcome()!.caught]).toEqual([[[BAG, 4, 1]], ['M900']]);
  });

  test('solo quien decide apunta las capturas; el juego del compañero no gasta la Ball por su cuenta', () => {
    joined();
    const site = ({ fake }: DuoGame, name: 'thrown' | 'caught' | 'foe') => fake.u32(C.catches[name].at & ~3) !== 0;
    expect([site(a, 'thrown'), site(a, 'caught'), site(a, 'foe')]).toEqual([true, true, true]);
    expect([site(b, 'thrown'), site(b, 'caught'), site(b, 'foe')]).toEqual([true, false, false]);
  });

  test('si la pareja se va, el retado sigue con el suyo a solas', () => {
    joined();
    a.duel.partnerGone();
    a.frame();
    expect(a.box('phase')).toBe(PHASE.alone);
    expect(a.side(1).map((m) => m.pid)).toEqual([900]);
    expect(a.duel.outcome()!.result).toBe('void');
  });
});
