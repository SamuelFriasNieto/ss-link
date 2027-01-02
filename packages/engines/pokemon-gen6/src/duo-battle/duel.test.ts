import { type DuoPacket, editPartyPk6, isEmptyPk6 } from '@ss-link/family-pokemon';
import { lz11 } from '@ss-link/system-3ds';
import { beforeEach, describe, expect, test } from 'vitest';
import { FakeDuo, mon, MOVES, RANDOM_PID } from '../test/fake-duo';
import { ORAS, XY } from '../test/fake-game';
import { mapFile } from '../test/fake-rom';
import { PATIENCE, PHASE, PLACES, SETUP } from './program';
import { caughtPacket, OURS, syncPacket } from './wire';

let a: FakeDuo;
let b: FakeDuo;
let flying: DuoPacket[];

/** Los dos juegos avanzan a la vez; lo que manda cada uno llega a los dos, en el mismo orden, en el siguiente fotograma. */
const run = (frames: number) => {
  for (let i = 0; i < frames; i++) {
    const now = flying;
    flying = [...a.frame(now), ...b.frame(now)];
  }
};
/** Lo mismo, dejando que llegue lo que se lee de la ROM. */
const settle = async (frames = 60) => {
  for (let i = 0; i < frames; i++) {
    run(1);
    await Promise.resolve();
  }
};
const ready = async (game: FakeDuo) => {
  game.duel.expect(true);
  for (let i = 0; i < 8; i++) await Promise.resolve();
  for (let i = 0; i < 8; i++) game.frame();
};
const decrypted = (raw: Uint8Array): Uint8Array => {
  let data = new Uint8Array(0);
  editPartyPk6(raw, (view) => void (data = new Uint8Array(view.buffer, view.byteOffset, view.byteLength).slice()));
  return data;
};
/** B acepta el reto de A y los dos llegan al combate. */
const together = (first: number, second?: number, options?: Parameters<FakeDuo['challenge']>[2]) => {
  a.challenge(first, second, options);
  run(2);
  b.duel.join(a.duel.challenge()!);
  a.duel.fightTogether();
  run(60);
};

beforeEach(async () => {
  flying = [];
  a = new FakeDuo([mon({ pid: 1, level: 10 }), mon({ pid: 2, level: 5 })]);
  b = new FakeDuo([mon({ pid: 3, level: 8 })]);
  await Promise.all([ready(a), ready(b)]);
});

describe('un entrenador reta', () => {
  test('el combate espera, con quién es, y a solas sigue', () => {
    expect(a.duel.available()).toBe(true);
    a.challenge(3, 4);
    a.frame();
    expect([a.duel.phase(), a.duel.challenge()]).toEqual(['challenged', { trainers: [3, 4], names: ['T3', 'T4'] }]);
    a.duel.fightAlone();
    for (let i = 0; i < 3; i++) a.frame();
    expect([a.duel.phase(), a.setupByte(SETUP.linked)]).toEqual(['busy', 0]);
    a.endBattle(1);
    for (let i = 0; i < 6; i++) a.frame();
    expect([a.duel.phase(), a.paid, a.duel.outcome()]).toEqual(['idle', [500], null]);
  });

  test.each([
    ['triples y rotatorios', { rule: 2 }],
    ['de los que se pueden perder', { canLose: 1 }],
    ['con esa marca', { marks: 0x100 }],
    ['aéreos, en los que no entran todos los del equipo', { sky: 1 }],
    ['que no son de entrenador', { foe: 0 }],
  ])('a solas: %s', (_, options) => {
    a.challenge(3, 4, options);
    for (let i = 0; i < 4; i++) a.frame();
    expect([a.duel.challenge(), a.duel.phase()]).toEqual([null, 'busy']);
  });

  test('sin pareja, o sin nadie que pueda luchar, no se retiene', () => {
    a.duel.expect(false);
    a.frame();
    a.challenge(3);
    a.frame();
    expect(a.duel.phase()).not.toBe('challenged');
    b.party([mon({ pid: 1, level: 5, hp: 0 }), mon({ pid: 2, level: 5, egg: true })]);
    b.now += 1000;
    b.frame();
    expect([b.box('armed'), b.duel.available()]).toEqual([0, expect.objectContaining({ reason: expect.any(String) })]);
  });

  test('si la app deja de contestar, el juego sigue solo', () => {
    a.challenge(3);
    a.frame();
    for (let i = 0; i <= PATIENCE + 3; i++) a.tick();
    expect(a.box('phase')).toBe(PHASE.idle);
    a.endBattle(1);
    for (let i = 0; i < 4; i++) a.tick();
    expect(a.paid).toEqual([500]);
  });
});

describe('juntos', () => {
  test('cada juego hace el mismo combate, desde su puesto, con el escenario y la música del retado', () => {
    together(3, 4);
    expect([a.duel.phase(), b.duel.phase()]).toEqual(['fighting', 'fighting']);
    expect([a, b].map((g) => [SETUP.rule, SETUP.linked, SETUP.mode, SETUP.seat].map(g.setupByte))).toEqual([
      [1, 1, 2, 0],
      [1, 1, 2, 2],
    ]);
    // El compañero también manda un saludo, vacío: el que cuenta es el del otro.
    const scene = Array.from({ length: 24 }, (_, i) => i + 1);
    for (const g of [a, b]) expect(Array.from({ length: 24 }, (_, i) => g.setupByte(SETUP.scene + i))).toEqual(scene);
    for (const g of [a, b])
      expect([1, 3].map((seat) => g.side(seat).map((m) => m.level))).toEqual([
        [9, 9],
        [8, 8],
      ]);
  });

  test('se esperan, y a los dos les llega lo de los dos en el mismo orden', () => {
    together(3, 4);
    expect(a.heard.map(([from]) => from)).toEqual([0, 1]);
    expect(b.heard).toEqual(a.heard);
  });

  test('un punto vale en cuanto han llegado los dos, aunque en el mismo mensaje venga ya el siguiente', () => {
    together(3, 4);
    const reached = (...packets: DuoPacket[]) => (b.duel.exchange(packets), b.box('reached'));
    expect([reached(syncPacket(0, 2)), reached(syncPacket(1, 2), syncPacket(0, 3)), reached(syncPacket(1, 3))]).toEqual([1, 2, 3]);
  });

  test('al ganar, cada uno cobra y se queda con lo suyo', async () => {
    together(3, 4);
    a.defeat({ slot: 0, exp: 400 });
    b.defeat({ slot: 0, exp: 88 });
    a.endBattle(1);
    b.endBattle(1);
    await settle();
    expect(a.duel.outcome()).toEqual({
      result: 'won',
      trainers: [3, 4],
      names: ['T3', 'T4'],
      prize: 500,
      levels: [{ name: 'Fénix', level: 11 }],
      exp: [{ name: 'Fénix', exp: 400, level: 11 }],
    });
    expect(b.duel.outcome()).toMatchObject({ result: 'won', prize: 500, levels: [], exp: [{ exp: 88 }] });
    expect([a.paid, b.paid, a.team()[0].level]).toEqual([[500], [500], 11]);
    expect([a.duel.phase(), b.duel.phase(), a.clean(), b.clean()]).toEqual(['idle', 'idle', true, true]);
  });

  // Los dos hacen la cuenta entera del combate. Si cada uno diera la experiencia a los suyos, dejarían de coincidir y la del
  // compañero se pararía: se quedaba sin lo de los demás rivales y sin sus movimientos.
  test('la experiencia no se da en mitad del combate: se apunta, sumada por Pokémon, y al acabar la cobra cada uno', async () => {
    const { hp, spe, spd } = a.team()[1].evs!;
    together(3, 4);
    expect([a.defeat({ slot: 1, exp: 10, evs: [1, 0, 0, 2, 0, 0] }, { slot: 0, exp: 30 }), b.defeat({ slot: 0, exp: 40 })]).toEqual([0, 0]);
    expect([a.defeat({ slot: 0, exp: 5 }, { slot: 1, exp: 7, evs: [0, 0, 0, 1, 0, 3] }), b.defeat({ slot: 0, exp: 60 })]).toEqual([0, 0]);
    a.endBattle(1);
    b.endBattle(1);
    await settle();
    expect(a.duel.outcome()?.exp).toEqual([
      { name: 'Fénix', exp: 35 },
      { name: 'Fénix', exp: 17 },
    ]);
    expect(b.duel.outcome()?.exp).toEqual([{ name: 'Fénix', exp: 100 }]);
    expect(a.team()[1].evs).toMatchObject({ hp: hp + 1, spe: spe + 3, spd: spd + 3 });
  });

  test('lo de un combate no pasa al siguiente', async () => {
    for (const exp of [40, 50]) {
      together(3, 4);
      b.defeat({ slot: 0, exp });
      a.endBattle(1);
      b.endBattle(1);
      await settle();
      expect(b.duel.outcome()?.exp).toEqual([{ name: 'Fénix', exp }]);
    }
  });

  test('al perder, lo ganado hasta entonces también se cobra', async () => {
    together(3, 4);
    b.defeat({ slot: 0, exp: 40 });
    a.endBattle(0);
    b.endBattle(0);
    await settle();
    expect(b.duel.outcome()).toMatchObject({ result: 'lost', exp: [{ exp: 40 }] });
  });

  test('el compañero aprende lo de cada nivel que sube, y sube sus PS lo que suben los máximos', async () => {
    together(3, 4);
    b.defeat({ slot: 0, exp: 1000 - 512 });
    a.endBattle(1);
    b.endBattle(1, [mon({ pid: 3, level: 8, hp: 12, moves: [33] })]);
    await settle();
    const [now] = b.team();
    expect([now.level, now.moves.map((m) => m.id), b.duel.moves()]).toEqual([10, [33, 510, 154], []]);
    expect([now.hp, now.maxHp]).toEqual([12 + 2, 30]);
  });

  test('a un debilitado no le vuelven los PS', async () => {
    together(3, 4);
    a.defeat({ slot: 1, exp: 100 });
    a.endBattle(1, [mon({ pid: 1, level: 10 }), mon({ pid: 2, level: 5, hp: 0 })]);
    b.endBattle(1);
    await settle();
    expect(a.team()[1]).toMatchObject({ level: 6, hp: 0 });
  });

  test('sin hueco, el jugador dice cuál olvida, con el mapa libre', async () => {
    together(3, 4);
    b.defeat({ slot: 0, exp: 1000 - 512 });
    a.endBattle(1);
    b.endBattle(1, [mon({ pid: 3, level: 8, moves: [1, 2, 3, 4] })]);
    await settle();
    expect(b.duel.moves()).toEqual([
      { pid: 3, name: 'Fénix', move: 510, knows: [1, 2, 3, 4] },
      { pid: 3, name: 'Fénix', move: 154, knows: [1, 2, 3, 4] },
    ]);
    b.duel.learn(3, 510, 2);
    run(10);
    expect(b.duel.moves()).toEqual([{ pid: 3, name: 'Fénix', move: 154, knows: [1, 2, 510, 4] }]);
    b.duel.learn(3, 154, null);
    run(10);
    expect([b.duel.moves(), b.team()[0].moves.map((m) => m.id)]).toEqual([[], [1, 2, 510, 4]]);
  });

  test('uno que ya se sabe no se vuelve a aprender', async () => {
    together(3, 4);
    b.defeat({ slot: 0, exp: 729 - 512 });
    a.endBattle(1);
    b.endBattle(1, [mon({ pid: 3, level: 8, moves: [510, 33] })]);
    await settle();
    expect([b.team()[0].moves.map((m) => m.id), b.duel.moves()]).toEqual([[510, 33], []]);
  });

  test('cada uno con su tope: se queda justo en ese nivel, y quien ya está no gana nada', async () => {
    a.cap = 10;
    b.cap = 9;
    together(3, 4);
    for (const g of [a, b]) g.defeat({ slot: 0, exp: 5000 });
    a.endBattle(1);
    b.endBattle(1);
    await settle();
    expect(a.duel.outcome()?.exp).toBeUndefined();
    expect(b.duel.outcome()?.exp).toEqual([{ name: 'Fénix', exp: 729 - 512, level: 9 }]);
    expect(b.team()[0].level).toBe(9);
  });

  test('nadie cobra hasta que los dos saben cómo ha acabado', () => {
    together(3, 4);
    b.endBattle(1);
    run(20);
    expect([b.paid, b.duel.phase()]).toEqual([[], 'fighting']);
    a.endBattle(0);
    run(20);
    // El juego del compañero creía haber ganado: pierde lo que toca a su más fuerte sin medallas, y va a curarse.
    expect([a.paid, b.paid, a.wentHome, b.wentHome]).toEqual([[-80], [-64], 1, 1]);
    expect([a, b].map((g) => g.duel.outcome())).toMatchObject([
      { result: 'lost', prize: 0 },
      { result: 'lost', prize: 0 },
    ]);
  });

  test('al perder en una escena, es su guion quien lleva a curarse', () => {
    together(3, 4, { script: 0x0a90_0000 });
    a.endBattle(0);
    b.endBattle(0);
    run(20);
    expect([a.wentHome, b.wentHome]).toEqual([0, 1]);
  });

  test('si se gana sin nadie en pie, el primero que no es un huevo vuelve con 1 PS', () => {
    together(3, 4);
    a.endBattle(1, [mon({ pid: 9, level: 1, hp: 5, egg: true }), mon({ pid: 1, level: 10, hp: 0 }), mon({ pid: 2, level: 5, hp: 0 })]);
    b.endBattle(1);
    run(20);
    expect(a.team().map((m) => m.hp)).toEqual([5, 1, 0]);
  });
});

test.each([
  ['dos entrenadores', [3, 4]],
  ['uno solo', [2]],
  ['uno solo, con un Pokémon prestado', [1]],
])('los de enfrente juegan como en un combate doble, sin atacarse entre ellos (#602): %s', (_, [first, second]) => {
  together(first, second);
  for (const g of [a, b]) expect(g.ai()).toEqual([0x87, 0x87]);
});

// El juego falso pone cada cosa donde dice su versión: si el motor lleva escrito el sitio de X e Y, aquí se ve.
describe.each([
  ['X e Y', XY],
  ['Rubí Omega', ORAS],
])('el mismo combate en cada programa: %s', (_, version) => {
  beforeEach(async () => {
    a = new FakeDuo([mon({ pid: 1, level: 10 }), mon({ pid: 2, level: 5 })], version);
    b = new FakeDuo([mon({ pid: 3, level: 8 })], version);
    await Promise.all([ready(a), ready(b)]);
  });
  const win = async () => {
    for (const g of [a, b]) {
      g.defeat({ slot: 0, exp: 40 });
      g.endBattle(1);
    }
    await settle();
  };

  test('a solas, el retado lo pelea y cobra él', () => {
    a.challenge(3, 4);
    a.frame();
    expect(a.duel.challenge()).toEqual({ trainers: [3, 4], names: ['T3', 'T4'] });
    a.duel.fightAlone();
    for (let i = 0; i < 3; i++) a.frame();
    a.endBattle(1);
    for (let i = 0; i < 6; i++) a.frame();
    expect([a.duel.phase(), a.paid, a.duel.outcome()]).toEqual(['idle', [500], null]);
  });

  test('juntos, cada uno desde su puesto, y los dos cobran y ganan lo suyo', async () => {
    together(3, 4);
    expect([a, b].map((g) => [g.duel.phase(), g.setupByte(SETUP.linked), g.setupByte(SETUP.seat)])).toEqual([
      ['fighting', 1, 0],
      ['fighting', 1, 2],
    ]);
    await win();
    for (const g of [a, b]) expect(g.duel.outcome()).toMatchObject({ result: 'won', prize: 500, exp: [{ exp: 40 }] });
    expect([a.paid, b.paid, a.clean(), b.clean()]).toEqual([[500], [500], true, true]);
  });

  test('con dos salvajes de la hierba', async () => {
    const [ROUTE, FIRST, SECOND] = [259, 659, 16];
    const grass = { kind: 1, slots: [...Array<[number, number]>(11).fill([FIRST, 3]), [SECOND, 4] as [number, number]] };
    for (const g of [a, b]) {
      g.zone(ROUTE, lz11(mapFile({ grass }, [], { oras: version === ORAS }))!);
      g.owns();
      g.random = 0.999;
      g.duel.expect(true, true);
    }
    run(2);
    a.encounter([mon({ pid: 900, level: 3, species: FIRST })]);
    run(1);
    expect(a.duel.challenge()).toMatchObject({ trainers: [], wild: { species: [FIRST, SECOND] } });
    b.duel.join(a.duel.challenge()!);
    a.duel.fightTogether();
    run(90);
    for (const g of [a, b]) expect([g.duel.phase(), g.side(1).map((m) => m.species)]).toEqual(['fighting', [FIRST, SECOND]]);
    await win();
    for (const g of [a, b]) expect([g.duel.outcome()?.result, g.duel.phase()]).toEqual(['won', 'idle']);
  });
});

describe('contra un entrenador solo', () => {
  test('los dos puestos de enfrente son suyos, con su equipo entero; quien decide, además, mueve los dos', () => {
    together(2);
    for (const g of [a, b]) expect([g.side(1).map((m) => m.level), g.side(3)]).toEqual([[11, 12, 13], []]);
    const changed = (g: FakeDuo) =>
      (['seats', 'mover', 'other', 'moves'] as const).map((piece) => [0xe3a03001, 0xe3a08002, 0xea000017, 0xe1a0300b].includes(g.battleWord(piece)));
    expect([changed(a), changed(b)]).toEqual([
      [true, true, true, true],
      [true, false, false, false],
    ]);
    expect(a.heard).toHaveLength(2);
  });

  test('si solo lleva un Pokémon, se le presta otro parecido', () => {
    together(1);
    for (const g of [a, b]) expect([g.side(1).map((m) => m.species), g.side(3)]).toEqual([[504, 519], []]);
  });
});

describe('la dificultad (ADR 0047)', () => {
  const hard = { difficulty: 'Hard', bosses: 2, trainers: null } as const;
  const [BENI, NORMAL] = [573, { difficulty: 'Normal', bosses: null, trainers: null } as const];
  const levels = (game: FakeDuo, seat = 1) => game.side(seat).map((m) => [m.species, m.level]);
  const agree = (settings: Parameters<FakeDuo['duel']['fightTogether']>[0], first: number, second?: number, level = b.duel.fighterLevel()) => {
    a.challenge(first, second);
    run(2);
    b.duel.join(a.duel.challenge()!);
    a.duel.fightTogether(settings, level);
    run(120);
  };

  test('el nivel de cada jugador es el del más alto de los suyos, sin contar los huevos', () => {
    a.party([mon({ pid: 1, level: 10 }), mon({ pid: 2, level: 40, egg: true })]);
    expect([a, b].map((g) => g.duel.fighterLevel())).toEqual([10, 8]);
  });

  test('juntos, el jefe del retado gana Pokémon y todos suben al nivel de la pareja', () => {
    agree(hard, BENI);
    // El más alto de cada uno: 10 y 8. El menor, más 2.
    expect(levels(a)).toEqual([
      [341, 10],
      [663, 10],
      [407, 10],
    ]);
    // El suyo conserva sus movimientos; los de más llevan los de su nivel nuevo. Nadie empieza herido.
    expect(a.side(1).map((m) => m.moves[0]?.id)).toEqual([MOVES.own, MOVES.relearned, MOVES.relearned]);
    expect(a.side(1).every((m) => m.hp === m.maxHp)).toBe(true);
    expect([a.created, a.duel.phase(), b.duel.phase(), a.heard.length]).toEqual([0, 'fighting', 'fighting', 2]);
  });

  test('el premio es el de antes de subir', () => {
    agree(hard, BENI);
    expect(a.prizeTimes()).toBeCloseTo(7 / 10, 5);
    expect(Math.trunc(10 * 4 * 10 * a.prizeTimes())).toBe(280);
  });

  test('a quien solo lleva uno, si gana alguno, no se le presta', () => {
    agree({ ...hard, bosses: null }, BENI);
    expect(levels(a)).toEqual([
      [341, 7],
      [663, 7],
      [407, 7],
    ]);
    expect(levels(a, 3)).toEqual([]);
  });

  test('el prestado también sube', () => {
    agree({ difficulty: 'Harder', bosses: null, trainers: 4 }, 1);
    expect(levels(a)).toEqual([
      [504, 12],
      [519, 12],
    ]);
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
    expect(a.prizeTimes()).toBe(1);
  });

  test('si el juego no sube a alguno, el combate no vale', () => {
    a.raises = 1;
    agree(hard, BENI);
    expect(a.duel.outcome()?.result).toBe('void');
  });

  describe('a solas', () => {
    beforeEach(async () => {
      a = new FakeDuo([mon({ pid: 1, level: 10 }), mon({ pid: 2, level: 5 })]);
      await solo(hard);
    });
    const solo = async (settings: Parameters<FakeDuo['duel']['soloSettings']>[0]) => {
      a.duel.soloSettings(settings);
      for (let i = 0; i < 8; i++) await Promise.resolve();
      for (let i = 0; i < 8; i++) a.frame();
    };
    const alone = (frames = 60) => {
      a.duel.fightAlone();
      for (let i = 0; i < frames; i++) a.frame();
    };

    test('también se retiene sin pareja, y sigue el combate del juego con el equipo cambiado', () => {
      expect(a.box('armed')).toBe(1);
      a.challenge(BENI);
      a.frame();
      expect(a.duel.phase()).toBe('challenged');
      alone(1);
      expect(a.duel.phase()).toBe('fighting');
      for (let i = 0; i < 60; i++) a.frame();
      expect(levels(a)).toEqual([
        [341, 12],
        [663, 12],
        [407, 12],
      ]);
      expect([a.box('phase'), a.duel.phase(), a.duel.outcome(), a.prizeTimes(), a.setupByte(SETUP.linked)]).toEqual([PHASE.idle, 'busy', null, 1, 0]);
    });

    test('contra dos, tres por equipo', () => {
      a.challenge(BENI, 3);
      a.frame();
      a.duel.soloSettings({ ...hard, difficulty: 'Harder' });
      alone();
      expect([levels(a, 1), levels(a, 3)]).toEqual([
        [
          [341, 12],
          [663, 12],
          [407, 12],
        ],
        [
          [504, 9],
          [505, 9],
        ],
      ]);
    });

    test('con los ajustes del juego no se retiene', async () => {
      await solo(NORMAL);
      expect(a.box('armed')).toBe(0);
      await solo(null);
      expect(a.box('armed')).toBe(0);
    });

    test('con acompañante, el combate se queda como en el juego', () => {
      a.challenge(BENI);
      a.companion();
      a.frame();
      alone();
      expect([levels(a), a.duel.phase()]).toEqual([[[341, 7]], 'busy']);
    });

    test('si algo falla, el equipo vuelve a estar como estaba, y se pelea', () => {
      a.challenge(BENI);
      a.frame();
      a.raises = 1;
      alone();
      expect([levels(a), a.duel.phase(), a.duel.outcome()]).toEqual([[[341, 7]], 'busy', null]);
    });

    test('si mientras tanto se carga un estado de antes, no se toca nada más', () => {
      const before = a.memory.checkpoint()!;
      a.challenge(BENI);
      a.frame();
      alone(2);
      before.back();
      for (let i = 0; i < 60; i++) a.frame();
      expect([a.duel.phase(), a.duel.outcome(), a.box('phase')]).toEqual(['idle', null, PHASE.idle]);
    });
  });

  test('si el compañero se va a mitad, el combate que se pelea a solas lleva los ajustes de a solas', () => {
    a.duel.soloSettings({ difficulty: 'Normal', bosses: 5, trainers: null });
    agree(hard, BENI);
    a.duel.partnerGone();
    expect(a.duel.outcome()?.result).toBe('void');
    for (let i = 0; i < 60; i++) a.frame();
    expect([levels(a), a.duel.phase()]).toEqual([[[341, 15]], 'busy']);
  });
});

describe('si el otro se va', () => {
  test('a mitad: el retado vuelve a tener su combate y lo pelea a solas; el compañero, a su mapa', () => {
    together(3, 4);
    a.duel.partnerGone();
    b.duel.partnerGone();
    expect([a, b].map((g) => g.duel.outcome()?.result)).toEqual(['void', 'void']);
    for (let i = 0; i < 4; i++) [a, b].forEach((g) => g.frame());
    expect([a.duel.phase(), a.setupByte(SETUP.linked), a.clean()]).toEqual(['busy', 0, true]);
    expect([b.duel.phase(), b.currentEvent, b.clean(), b.team().map((m) => m.pid)]).toEqual(['idle', 0, true, [3]]);
    a.endBattle(1);
    for (let i = 0; i < 6; i++) a.frame();
    expect(a.paid).toEqual([500]);
  });

  test('con el combate ya decidido no cambia nada', () => {
    together(3, 4);
    a.endBattle(1);
    for (let i = 0; i < 40 && a.box('settled') === 0; i++) a.frame();
    a.duel.partnerGone();
    for (let i = 0; i < 20; i++) a.frame();
    expect(a.duel.outcome()).toMatchObject({ result: 'won', prize: 500 });
  });

  test('si nunca llega a saludar, el retado no espera siempre', () => {
    a.challenge(3, 4);
    a.frame();
    a.duel.fightTogether();
    a.frame();
    a.now += 61_000;
    a.frame();
    expect(a.duel.outcome()).toMatchObject({ result: 'void' });
  });

  test('lo que manda y no es del juego no llega: se deja de jugar con él', () => {
    together(3, 4);
    a.frame([{ from: 1, type: 0x99, data: new Uint8Array(3) }]);
    expect(a.duel.outcome()).toMatchObject({ result: 'void' });
  });

  test.each([
    ['un paquete que no se entiende', [20, 0xff, 9, 4]],
    ['más de lo que cabe', [0x20000]],
  ])('si en lo que manda el juego hay %s, no se espera para siempre', (_, queue) => {
    together(3, 4);
    const [used, ...packet] = queue;
    a.w32(PLACES.out, used);
    packet.forEach((v, i) => a.w32(PLACES.out + 16 + i * 4, v));
    a.duel.exchange([]);
    expect(a.duel.outcome()).toMatchObject({ result: 'void' });
  });

  test('con un DllBattle que no se conoce, tampoco', () => {
    for (const g of [a, b]) g.otherBattle();
    together(2);
    expect([a, b].map((g) => g.duel.outcome()?.result)).toEqual(['void', 'void']);
  });

  test('sin poder volver atrás, no se empieza', () => {
    a.canCheckpoint = false;
    together(3, 4);
    expect([a.duel.outcome()?.result, a.setupByte(SETUP.linked)]).toEqual(['void', 0]);
  });
});

describe('quien se une', () => {
  test('desde que acepta no se le retiene otro combate, aunque le reten en ese mismo fotograma', () => {
    b.duel.join({ trainers: [3, 4], names: [] });
    b.challenge(2);
    b.frame();
    expect(b.box('phase')).toBe(PHASE.idle);
  });

  test('no entra con un entrenador que no existe', () => {
    for (const trainers of [[], [99], [0], [3, 4, 5]]) {
      b.duel.join({ trainers, names: [] });
      expect(b.duel.phase()).toBe('idle');
    }
  });

  test('espera a que su mapa quede libre, y puede arrepentirse', () => {
    b.event(true);
    b.duel.join({ trainers: [3, 4], names: [] });
    for (let i = 0; i < 10; i++) b.frame();
    expect(b.duel.phase()).toBe('joining');
    b.duel.cancel();
    expect([b.duel.phase(), b.duel.outcome()?.result]).toEqual(['idle', 'void']);
  });
});

describe('los dos ante el mismo miembro de la Liga (ADR 0057)', () => {
  const [MALVA, ROOM, BEATEN, CLEARED] = [269, 251, 375, 2640];
  const SCRIPT = 0x0a90_0000;
  const held = (frames = 2) => {
    for (const g of [a, b]) g.challenge(MALVA, 0, { script: SCRIPT });
    run(frames);
  };
  const beside = () => {
    held();
    const lead = a.duel.challenge()!;
    a.duel.fightTogether();
    b.duel.fightBeside(lead);
    run(60);
  };

  test('el reto dice quién es, y si la partida ya la ha ganado', () => {
    b.flag(CLEARED);
    held(1);
    expect(a.duel.challenge()).toEqual({ trainers: [MALVA], names: ['T269'], seat: 'league-malva' });
    expect(b.duel.challenge()).toEqual({ trainers: [MALVA], names: ['T269'], seat: 'league-malva', cleared: true });
  });

  test('los que quedan por delante salen de la zona cargada, también en combate, y de las marcas', () => {
    expect(a.duel.ahead()).toEqual([]);
    a.zone(ROOM, new Uint8Array(0x20));
    a.flag(BEATEN);
    a.modules('DllBattle');
    expect(a.duel.ahead()).toEqual(['league-siebold', 'league-wikstrom', 'league-drasna', 'league-diantha']);
    a.reset();
    expect(a.duel.ahead()).toEqual([]);
  });

  test('en Rubí Omega y Zafiro Alfa, cada uno en su vuelta: el reto es ante el mismo, y quedan los suyos', async () => {
    const [SIXTO, SIXTO_AGAIN, LOBBY, WON, BOY] = [553, 909, 364, 2720, 16498];
    a = new FakeDuo([mon({ pid: 1, level: 60 })], ORAS);
    b = new FakeDuo([mon({ pid: 3, level: 60 })], ORAS);
    await Promise.all([ready(a), ready(b)]);
    for (const g of [a, b]) g.zone(LOBBY, new Uint8Array(0x20));
    for (const trainer of [553, 554, 555, 556, 557]) b.flag(1740 + trainer);
    b.flag(WON);
    expect([a.duel.ahead().length, b.duel.ahead()]).toEqual([5, []]);
    b.variable(BOY, 6);
    expect(b.duel.ahead()).toEqual(a.duel.ahead());
    b.girl();
    expect(b.duel.ahead()).toEqual([]);
    a.challenge(SIXTO, 0, { script: SCRIPT });
    b.challenge(SIXTO_AGAIN, 0, { script: SCRIPT });
    run(1);
    expect(a.duel.challenge()).toEqual({ trainers: [SIXTO], names: ['T553'], seat: 'league-sidney' });
    expect(b.duel.challenge()).toEqual({ trainers: [SIXTO_AGAIN], names: ['T909'], seat: 'league-sidney', cleared: true });
  });

  test('el compañero lucha desde su propio combate, en el puesto 2, y su guion sigue', () => {
    beside();
    const event = b.currentEvent;
    expect([a.duel.phase(), b.duel.phase(), b.currentEvent]).toEqual(['fighting', 'fighting', event]);
    expect([a, b].map((g) => [SETUP.linked, SETUP.seat].map(g.setupByte))).toEqual([
      [1, 0],
      [1, 2],
    ]);
    expect([a, b].map((g) => g.side(1).map((m) => m.level))).toEqual([
      [63, 63],
      [63, 63],
    ]);
    expect(b.heard).toEqual(a.heard);
    b.defeat({ slot: 0, exp: 88 });
    a.endBattle(1);
    b.endBattle(1);
    run(20);
    expect(b.duel.outcome()).toMatchObject({ result: 'won', trainers: [MALVA], prize: 500, exp: [{ exp: 88 }] });
    expect([b.paid, b.clean(), b.duel.phase()]).toEqual([[500], true, 'idle']);
  });

  test('al perder, es el guion de cada uno quien lleva a curarse', () => {
    beside();
    a.endBattle(0);
    b.endBattle(1);
    run(20);
    expect([a, b].map((g) => [g.duel.outcome()?.result, g.wentHome])).toEqual([
      ['lost', 0],
      ['lost', 0],
    ]);
  });

  test.each([
    ['antes de empezar', 3],
    ['a mitad', 60],
  ])('si el retado se va %s, su combate vuelve a como estaba y lo pelea a solas', (_, frames) => {
    held();
    const lead = a.duel.challenge()!;
    if (frames > 10) a.duel.fightTogether();
    b.duel.fightBeside(lead);
    run(frames);
    b.duel.partnerGone();
    for (let i = 0; i < 4; i++) b.frame();
    expect([b.duel.outcome()?.result, b.duel.phase(), b.setupByte(SETUP.linked), b.clean()]).toEqual(['void', 'busy', 0, true]);
    expect(b.side(1).map((m) => m.level)).toEqual([63, 63]);
    b.endBattle(1);
    for (let i = 0; i < 6; i++) b.frame();
    expect(b.paid).toEqual([500]);
  });

  test('sin combate retenido, o con uno que no se puede cargar, no hace nada', () => {
    b.duel.fightBeside({ trainers: [MALVA], names: [] });
    expect(b.duel.phase()).toBe('idle');
    held(1);
    b.duel.fightBeside({ trainers: [9999], names: [], seat: 'league-malva' });
    expect(b.duel.phase()).toBe('challenged');
  });

  test('sin poder volver atrás, cada uno pelea el suyo', () => {
    b.canCheckpoint = false;
    held();
    b.duel.fightBeside(a.duel.challenge()!);
    run(3);
    expect([b.duel.outcome()?.result, b.duel.phase(), b.setupByte(SETUP.linked)]).toEqual(['void', 'busy', 0]);
  });
});

describe('los salvajes en pareja (ADR 0050)', () => {
  const [ROUTE, BUNNELBY, PIDGEY] = [259, 659, 16];
  const GRASS = { grass: { kind: 1, slots: [...Array<[number, number]>(11).fill([BUNNELBY, 3]), [PIDGEY, 4, 4, 1] as [number, number, number, number]] } };
  const first = mon({ pid: 900, level: 3, species: BUNNELBY });
  const second = { species: PIDGEY, level: 4 };

  beforeEach(() => {
    for (const g of [a, b]) {
      g.zone(ROUTE, lz11(mapFile(GRASS))!);
      g.owns();
      g.random = 0.999;
      g.duel.expect(true, true);
    }
    run(2);
  });
  const met = (options?: Parameters<FakeDuo['encounter']>[1]) => {
    a.encounter([first], options);
    run(1);
  };
  const paired = (options?: Parameters<FakeDuo['encounter']>[1]) => {
    met(options);
    b.duel.join(a.duel.challenge()!);
    a.duel.fightTogether();
    run(90);
  };
  const end = async (result: 0 | 1 | 3 | 5, caught?: number) => {
    a.endBattle(result, undefined, caught);
    b.endBattle(result === 5 ? 1 : result);
    await settle();
  };

  test('el encuentro espera, con las especies de los dos, y a solas sigue', () => {
    met();
    expect([a.duel.phase(), a.duel.challenge()]).toEqual([
      'challenged',
      { trainers: [], names: [], wild: { species: [BUNNELBY, PIDGEY], transition: 0, music: 0 } },
    ]);
    a.duel.fightAlone();
    for (let i = 0; i < 4; i++) a.frame();
    expect([a.duel.phase(), a.side(1).map((m) => m.species), a.setupByte(SETUP.linked)]).toEqual(['busy', [BUNNELBY], 0]);
  });

  test.each([
    ['una horda', [first, first, first, first, first], {}],
    ['los de un guion', [first], { fixed: true }],
    ['los que llevan una marca suya, como los del Pokéradar', [first], { marks: 0x80 }],
    ['los que no son de la tabla del mapa', [mon({ pid: 1, level: 30, species: 150 })], {}],
  ])('a solas: %s', (_, mons, options) => {
    a.encounter(mons, options);
    for (let i = 0; i < 4; i++) a.frame();
    expect([a.duel.challenge(), a.duel.phase()]).toEqual([null, 'busy']);
  });

  test('sin la pareja cerca, a solas', () => {
    a.duel.expect(true);
    met();
    expect(a.duel.challenge()).toBeNull();
  });

  test('en un mapa sin tabla, a solas', () => {
    a.zone(3, lz11(mapFile())!);
    met();
    expect(a.duel.challenge()).toBeNull();
  });

  test('los ajustes a solas no son para los salvajes', () => {
    a.duel.soloSettings({ difficulty: 'Harder', bosses: 50, trainers: 50 });
    met();
    a.duel.fightAlone();
    const phases = [a.duel.phase(), ...Array.from({ length: 4 }, () => (a.frame(), a.duel.phase()))];
    expect([phases.includes('fighting'), a.setupByte(SETUP.linked), a.side(1).map((m) => m.level), a.created]).toEqual([false, 0, [3], 0]);
  });

  test('puede unirse ya con el mapa libre, alguien que luche y sin Repelente', () => {
    expect(b.duel.wildReady()).toBe(true);
    b.event(true);
    expect(b.duel.wildReady()).toBe(false);
    b.event(false);
    b.repelSteps(100);
    expect(b.duel.wildReady()).toBe(false);
    b.repelSteps(0);
    b.noWild = true;
    expect(b.duel.wildReady()).toBe(false);
    b.noWild = false;
    b.party([mon({ pid: 3, level: 8, hp: 0 })]);
    b.now += 1000;
    b.frame();
    expect(b.duel.wildReady()).toBe(false);
  });

  test('unos salvajes que no existen no se aceptan', () => {
    for (const species of [[BUNNELBY], [BUNNELBY, 722], [0, BUNNELBY], [BUNNELBY, PIDGEY, PIDGEY]])
      b.duel.join({ trainers: [], names: [], wild: { species, transition: 0, music: 0 } });
    b.duel.join({ trainers: [3], names: [], wild: { species: [BUNNELBY, PIDGEY], transition: 0, music: 0 } });
    expect(b.duel.phase()).toBe('idle');
  });

  test('los dos llegan al mismo combate, con los dos salvajes en el mismo equipo de enfrente', () => {
    paired();
    expect([a.duel.phase(), b.duel.phase(), a.heard.length, b.heard]).toEqual(['fighting', 'fighting', 2, a.heard]);
    for (const [i, g] of [a, b].entries()) {
      expect([SETUP.foe, SETUP.rule, SETUP.linked, SETUP.mode, SETUP.seat].map(g.setupByte)).toEqual([0, 1, 1, 2, i * 2]);
      expect([g.side(1).map((m) => m.species), g.side(3)]).toEqual([[BUNNELBY, PIDGEY], []]);
      // El juego del compañero los recibe: un hueco a medio vaciar haría que no los aceptara.
      expect([...g.slots(1).slice(2), ...g.slots(3)].every(isEmptyPk6)).toBe(true);
    }
  });

  test('el segundo es de la tabla, con su forma, y nace como los del juego: al azar, y de quien se lo ha encontrado', () => {
    paired();
    expect(a.side(1)[1]).toMatchObject({ ...second, form: 1, pid: RANDOM_PID });
    const owner = (raw: Uint8Array) => new DataView(raw.buffer, raw.byteOffset).getUint32(0x0c, true);
    const [one, two] = a.slots(1).map(decrypted);
    expect([owner(two), a.created]).toEqual([owner(one), 0]);
  });

  test('la cuenta de una captura sale igual en los dos: el compañero lleva todo lo del retado', () => {
    a.owns(PIDGEY, 1, 2);
    a.hour = 3;
    b.owns(BUNNELBY);
    paired({ sure: 1, power: 7, marks: 0x4000 | 0x40 });
    expect([b.roll(BUNNELBY), b.roll(PIDGEY)]).toEqual([
      { caught: 3, had: 0, power: 7, hour: 3 },
      { caught: 3, had: 1, power: 7, hour: 3 },
    ]);
    expect(b.setupByte(SETUP.sure)).toBe(1);
    // La hora, el tiempo, el terreno y el escenario; las marcas, sin la de que ese jugador no había visto nunca al primero.
    expect(Array.from({ length: 64 }, (_, i) => b.setupByte(SETUP.situation + i))).toEqual(Array.from({ length: 64 }, (_, i) => i + 1));
    expect(b.setup(SETUP.marks)).toBe(0x4000);
    // El retado no cambia nada suyo.
    expect(a.roll(BUNNELBY)).toEqual({ caught: 99, had: 99, power: 7, hour: 99 });
  });

  test.each([
    ['ganar', 1],
    ['huir', 3],
  ] as const)('al %s, cada uno se queda con su experiencia, sin premio ni capturas', async (_, result) => {
    paired();
    a.defeat({ slot: 0, exp: 40 });
    b.defeat({ slot: 0, exp: 30 });
    await end(result);
    expect(a.duel.outcome()).toEqual({ result: 'won', trainers: [], names: [], prize: 0, levels: [], exp: [{ name: 'Fénix', exp: 40 }] });
    expect(b.duel.outcome()).toMatchObject({ result: 'won', prize: 0, exp: [{ exp: 30 }] });
    expect([a, b].map((g) => [g.team().length, g.duel.phase(), g.clean(), g.wentHome])).toEqual([
      [2, 'idle', true, 0],
      [1, 'idle', true, 0],
    ]);
  });

  test('al perder, los dos van a curarse', async () => {
    paired();
    a.endBattle(0);
    b.endBattle(1);
    await settle();
    expect([a, b].map((g) => [g.duel.outcome()?.result, g.wentHome])).toEqual([
      ['lost', 1],
      ['lost', 1],
    ]);
  });

  test('lo que captura el retado es suyo, y el compañero no se lleva nada', async () => {
    paired();
    a.throwBall(0);
    await end(5, 1);
    expect([a.duel.outcome()?.caught, b.duel.outcome()?.caught]).toEqual([['Fénix'], undefined]);
    expect([a.team().map((m) => m.species), b.team().length]).toEqual([[653, 653, PIDGEY], 1]);
  });

  test('lo que captura el compañero entra en su partida, y no en la del retado', async () => {
    paired();
    // Primero falla el retado: cuenta quien ha lanzado la última.
    a.throwBall(0);
    a.throwBall(2);
    run(3);
    await end(5, 1);
    expect([a.duel.outcome(), b.duel.outcome()].map((o) => [o?.result, o?.caught])).toEqual([
      ['won', undefined],
      ['won', ['Fénix']],
    ]);
    expect([a.team().length, b.team().map((m) => m.species)]).toEqual([2, [653, PIDGEY]]);
    expect(b.team()[1]).toEqual(a.side(1)[1]);
  });

  test('uno que no era de ese combate no entra en la partida', async () => {
    paired();
    b.duel.exchange([caughtPacket(mon({ pid: 5, level: 5, species: 150 }))]);
    await end(1);
    expect([b.duel.outcome()?.caught, b.team().length]).toEqual([undefined, 1]);
  });

  test('si los dos encuentran los suyos a la vez, los de uno se anulan sin combate y entra en los del otro', () => {
    met();
    b.encounter([first]);
    run(1);
    const theirs = a.duel.challenge()!;
    b.duel.drop();
    expect([b.duel.phase(), b.duel.challenge()]).toEqual(['idle', null]);
    b.duel.join(theirs);
    a.duel.fightTogether();
    run(90);
    expect([a.duel.phase(), b.duel.phase(), b.setupByte(SETUP.seat)]).toEqual(['fighting', 'fighting', 2]);
  });

  test('anular no toca un combate que no es de salvajes', () => {
    a.challenge(3);
    run(1);
    a.duel.drop();
    expect(a.duel.phase()).toBe('challenged');
  });

  test('si el compañero se va a mitad, el retado vuelve a tener su salvaje, solo', () => {
    paired();
    a.duel.partnerGone();
    b.duel.partnerGone();
    for (let i = 0; i < 4; i++) [a, b].forEach((g) => g.frame());
    expect([a.duel.outcome()?.result, a.duel.phase(), a.side(1).map((m) => m.species), a.setupByte(SETUP.linked)]).toEqual(['void', 'busy', [BUNNELBY], 0]);
    expect([b.duel.phase(), b.currentEvent, b.clean()]).toEqual(['idle', 0, true]);
  });

  test('un saludo sin lo que decide las capturas no vale', () => {
    met();
    b.duel.join(a.duel.challenge()!);
    for (let i = 0; i < 90; i++) b.frame(i === 40 ? [{ from: 0, type: OURS.hello, data: new Uint8Array(24) }] : []);
    expect(b.duel.outcome()?.result).toBe('void');
  });

  test('con un DllBattle en el que no se sabe cómo se captura, el compañero lo deja', () => {
    b.otherRoll();
    paired();
    expect(b.duel.outcome()?.result).toBe('void');
  });
});

describe('un estado guardado', () => {
  test('de antes de tener nuestra memoria: el combate no vale, y se vuelve a pedir', async () => {
    const other = new FakeDuo([mon({ pid: 1, level: 10 })]);
    const before = other.memory.checkpoint()!;
    await ready(other);
    other.challenge(3);
    other.frame();
    other.duel.fightTogether();
    other.frame();
    before.back();
    for (let i = 0; i < 10; i++) other.frame();
    // El compañero saluda cuando el combate retenido ya no está: no se toca lo que haya ahora en su sitio.
    other.frame([{ from: 1, type: OURS.hello, data: new Uint8Array(24) }]);
    for (let i = 0; i < 10; i++) other.frame();
    expect([other.duel.outcome()?.result, other.setupByte(SETUP.linked), other.clean()]).toEqual(['void', 0, true]);
  });

  test('de mitad de un combate en pareja que ya no se lleva: se devuelven las funciones del juego', async () => {
    together(3, 4);
    const back = a.memory.checkpoint()!;
    a.duel.partnerGone();
    for (let i = 0; i < 4; i++) a.frame();
    back.back();
    expect(a.clean()).toBe(false);
    a.endBattle(1);
    for (let i = 0; i < 6; i++) a.frame();
    expect([a.clean(), a.box('phase')]).toEqual([true, PHASE.idle]);
  });
});
