import { type BattleOptions, type DuoPacket, editPartyPk6, emptyPk6, toWire, type WirePokemon } from '@ss-link/family-pokemon';
import { beforeEach, describe, expect, test } from 'vitest';
import { FakeDuo, mon } from '../test/fake-duo';
import { ORAS } from '../test/fake-game';
import { PATIENCE, PHASE, PLACES, SETUP } from './program';
import { endPacket } from './wire';

let a: FakeDuo;
let b: FakeDuo;
let flying: DuoPacket[];
const PLAIN: BattleOptions = { wager: 300, exp: false, double: false };
const player = (game: FakeDuo) => game.duel.player;

/** Los dos avanzan a la vez; lo que manda cada uno llega a los dos en el siguiente fotograma. */
const run = (frames: number) => {
  for (let i = 0; i < frames; i++) {
    const now = flying;
    flying = [...a.versus(now), ...b.versus(now)];
  }
};
/** Lo mismo, dejando que llegue lo que se lee de la ROM. */
const settle = async (frames = 120) => {
  for (let i = 0; i < frames; i++) {
    run(1);
    await Promise.resolve();
  }
};
const ready = async (game: FakeDuo) => {
  player(game).status();
  for (let i = 0; i < 8; i++) await Promise.resolve();
  for (let i = 0; i < 8; i++) game.versus();
};
const prepare = (options: Partial<BattleOptions> = {}) => {
  const teams = [a, b].map((g) => player(g).reserve()!);
  run(20);
  [a, b].forEach((g, i) => expect(player(g).prepare(i as 0 | 1, { ...PLAIN, ...options }, teams[1 - i])).toBe(true));
};
/** Los dos aceptan y empiezan el combate. */
const fight = (options: Partial<BattleOptions> = {}) => {
  prepare(options);
  for (const g of [a, b]) player(g).start();
  run(60);
};
const levels = (game: FakeDuo) => game.team().map((m) => m.level);
const outcomes = () => [a, b].map((g) => player(g).outcome());
const money = () => [a.money(), b.money()];
const free = (game: FakeDuo) => player(game).status().busy === null;

beforeEach(async () => {
  flying = [];
  a = new FakeDuo([mon({ pid: 1, level: 10 }), mon({ pid: 2, level: 5 })]);
  b = new FakeDuo([mon({ pid: 3, level: 8 }), mon({ pid: 4, level: 9 })]);
  for (const g of [a, b]) {
    g.money(1000);
    await ready(g);
  }
});

describe('antes de empezar', () => {
  test('dice con quién puede combatir, cuánto dinero tiene y cuántos pueden luchar', () => {
    expect(player(a).status()).toEqual({ rules: 'xy', format: 'pk6', money: 1000, fighters: 2, busy: null });
    a.money(2_000_000);
    expect(player(a).status().money).toBe(999_999); // lo que admite el canal de los retos
    a.party([mon({ pid: 1, level: 5, hp: 0 }), mon({ pid: 2, level: 5, egg: true })]);
    a.now += 1000;
    expect(player(a).status()).toMatchObject({ fighters: 0, busy: 'No se puede combatir ahora' });
  });

  test('hasta que nadie pregunta no se pone nada en el juego', async () => {
    const other = new FakeDuo([mon({ pid: 5, level: 5 })]);
    for (let i = 0; i < 8; i++) {
      other.frame();
      await Promise.resolve();
    }
    expect(other.memory.read('main', { address: PLACES.code, length: 4 })?.u32(PLACES.code) ?? 0).toBe(0);
    expect(player(other).status().busy).toBe('No se puede combatir ahora');
  });

  test('si el juego no es el que se conoce, se dice', async () => {
    const other = new FakeDuo([mon({ pid: 5, level: 5 })]);
    other.put(0x0042_4000, new Uint8Array(0x100));
    await ready(other);
    expect(player(other).status().busy).toBe('Esta versión del juego no permite combatir entre jugadores');
  });

  test('con el mapa ocupado no se puede', () => {
    a.challenge(3);
    expect([player(a).status().busy, player(a).reserve()]).toEqual(['No se puede combatir ahora', null]);
  });

  test('la reserva deja quieto el mapa y da el equipo entero; cancelarla lo devuelve todo', () => {
    const team = player(a).reserve()!;
    expect(team.map((m) => m.format)).toEqual(['pk6', 'pk6']);
    expect(player(a).reserve()).toBeNull();
    run(20);
    expect([a.box('phase'), free(a)]).toEqual([PHASE.held, false]);
    run(PATIENCE + 100);
    expect(a.box('phase')).toBe(PHASE.held);
    // Lo de los combates en pareja no lo suelta.
    a.duel.partnerGone();
    a.duel.cancel();
    expect(a.box('phase')).toBe(PHASE.held);
    player(a).cancel();
    run(2);
    expect([a.box('phase'), a.duel.phase(), free(a), a.money(), player(a).outcome(), a.duel.outcome()]).toEqual([PHASE.idle, 'idle', true, 1000, null, null]);
    expect(player(a).reserve()).toEqual(team);
  });

  test('sin punto de retorno no se reserva', () => {
    a.canCheckpoint = false;
    expect([player(a).reserve(), a.duel.phase(), a.duel.outcome()]).toEqual([null, 'idle', null]);
  });

  test('no se prepara con una apuesta o un equipo que no valen', () => {
    const theirs = player(b).reserve()!;
    const tryIt = (options: Partial<BattleOptions>, team: readonly WirePokemon[] = theirs) => player(a).prepare(0, { ...PLAIN, ...options }, team);
    expect(tryIt({})).toBe(false); // sin reservar
    player(a).reserve();
    for (const wager of [-1, 0.5, 1001, NaN]) expect(tryIt({ wager }), `${wager}`).toBe(false);
    const fallen = toWire(mon({ pid: 9, level: 5, hp: 0 }), 'pk6');
    for (const team of [
      [],
      [fallen],
      [...theirs, { ...theirs[0], format: 'pk5' as const }],
      [...theirs, toWire(emptyPk6(), 'pk6')],
      [{ ...theirs[0], data: 'mal' }],
    ])
      expect(tryIt({}, team)).toBe(false);
    expect(tryIt({ double: true }, [theirs[0], fallen])).toBe(false);
    expect(tryIt({ double: true })).toBe(true);
    expect(tryIt({})).toBe(false); // ya está
  });

  test.each([
    ['un objeto', (data: DataView) => data.setUint16(0x0a, 718, true)],
    ['una habilidad', (data: DataView) => data.setUint8(0x14, 189)],
    ['un movimiento', (data: DataView) => data.setUint16(0x5a, 618, true)],
  ])('en X e Y no se admite %s que solo está en Rubí Omega', async (_, change) => {
    const newer = [toWire(editPartyPk6(mon({ pid: 9, level: 5 }), change)!, 'pk6')];
    player(a).reserve();
    expect(player(a).prepare(0, PLAIN, newer)).toBe(false);
    const oras = new FakeDuo([mon({ pid: 1, level: 10 })], ORAS);
    oras.money(1000);
    await ready(oras);
    player(oras).reserve();
    expect(player(oras).prepare(0, PLAIN, newer)).toBe(true);
  });

  test('una partida cargada mientras se espera suelta la reserva', () => {
    player(a).reserve();
    run(20);
    a.setBox('phase', PHASE.idle);
    run(3);
    expect([a.duel.phase(), player(a).outcome(), a.money()]).toEqual(['idle', null, 1000]);
  });

  test('si se suelta ya preparada, el reto acaba en empate: la sala ya cuenta con él', () => {
    prepare({ wager: 300 });
    a.setBox('phase', PHASE.idle);
    run(3);
    player(a).start();
    expect([a.duel.phase(), player(a).outcome(), a.money()]).toEqual(['idle', 'draw', 1000]);
  });
});

describe('el combate', () => {
  test.each([
    [false, 0],
    [true, 1],
  ])('cada juego lo llena desde su puesto, con la conexión de la app (doble: %s)', (double, rule) => {
    fight({ double });
    [a, b].forEach((g, side) => {
      expect([0, SETUP.rule, SETUP.linked, SETUP.mode, SETUP.seat].map(g.setupByte)).toEqual([3, rule, 1, 0, side]);
      expect([g.box('phase'), g.box('id'), g.setup(SETUP.net)]).toEqual([PHASE.fight, side, PLACES.net]);
      expect([g.duel.outcome(), g.duel.challenge()]).toEqual([null, null]);
    });
    expect(a.heard.map(([from]) => from)).toEqual([0, 1]);
    expect(b.heard).toEqual(a.heard);
  });

  test.each([
    [1, 0, ['won', 'lost'], [1300, 700]],
    [0, 1, ['lost', 'won'], [700, 1300]],
    [2, 2, ['draw', 'draw'], [1000, 1000]],
  ] as const)('con resultado %i, la apuesta cambia de manos una vez y los equipos vuelven como estaban', (mine, theirs, results, after) => {
    const before = [a.team(), b.team()];
    fight();
    a.endBattle(mine, [mon({ pid: 1, level: 10, hp: 0 })]);
    b.endBattle(theirs, [mon({ pid: 3, level: 8, hp: 0 })]);
    run(40);
    expect([outcomes(), money()]).toEqual([results, after]);
    expect([a.team(), b.team()]).toEqual(before);
    for (const g of [a, b]) {
      expect([g.duel.phase(), g.box('phase'), free(g), g.clean(), g.stranded, g.wentHome]).toEqual(['idle', PHASE.idle, true, true, 0, 0]);
      player(g).opponentLeft();
      player(g).surrender();
    }
    run(5);
    expect(money()).toEqual(after);
    // Y se puede volver a retar.
    expect(player(a).reserve()).toHaveLength(2);
    expect(player(a).outcome()).toBeNull();
  });

  test('en Rubí Omega, lo mismo, con sus reglas', async () => {
    a = new FakeDuo([mon({ pid: 1, level: 10 })], ORAS);
    b = new FakeDuo([mon({ pid: 3, level: 8 })], ORAS);
    for (const g of [a, b]) {
      g.money(1000);
      await ready(g);
    }
    expect(player(a).status()).toEqual({ rules: 'oras', format: 'pk6', money: 1000, fighters: 1, busy: null });
    const before = [a.team(), b.team()];
    fight();
    expect([a, b].map((g) => [g.setupByte(0), g.setupByte(SETUP.linked), g.setupByte(SETUP.seat)])).toEqual([
      [3, 1, 0],
      [3, 1, 1],
    ]);
    a.endBattle(1, [mon({ pid: 1, level: 10, hp: 0 })]);
    b.endBattle(0, [mon({ pid: 3, level: 8, hp: 0 })]);
    run(40);
    expect([outcomes(), money(), [a.team(), b.team()]]).toEqual([['won', 'lost'], [1300, 700], before]);
  });

  test('el resultado que vale es el del lado 0', () => {
    fight();
    a.endBattle(1);
    b.endBattle(1);
    run(40);
    expect([outcomes(), money()]).toEqual([
      ['won', 'lost'],
      [1300, 700],
    ]);
  });

  test('el dinero no pasa del tope del juego', () => {
    b.money(9_999_900);
    fight();
    a.endBattle(0);
    b.endBattle(1);
    run(40);
    expect(money()).toEqual([700, 9_999_999]);
  });

  test('lo que no es de un reto acaba en empate, donde estaban', () => {
    fight();
    a.versus();
    player(a).exchange([endPacket(true)]);
    run(1);
    expect([player(a).outcome(), a.money(), a.duel.phase()]).toEqual(['draw', 1000, 'idle']);
  });

  test('un estado de antes acaba en empate', () => {
    fight();
    a.setBox('phase', PHASE.idle);
    run(3);
    expect([player(a).outcome(), a.money(), a.duel.phase()]).toEqual(['draw', 1000, 'idle']);
  });

  test('con otra pieza de combate, empate', () => {
    prepare();
    a.versus();
    for (const g of [a, b]) player(g).start();
    // La pieza se carga al empezar: se cambia en cuanto está.
    for (let i = 0; i < 40; i++) {
      a.otherBattle();
      run(1);
    }
    expect(player(a).outcome()).toBe('draw');
  });
});

describe('con experiencia', () => {
  /** Sube al 11: 11³. */
  const UP = 11 ** 3 - 10 ** 3;
  const fall = () => {
    a.defeat({ slot: 0, exp: UP, evs: [3, 0, 0, 0, 0, 0] });
    b.defeat({ slot: 1, exp: 10 ** 3 - 9 ** 3 });
  };

  test('el juego la calcula, y cada uno mira a los del otro; sin ella, no se toca', () => {
    fight();
    const before = (['foe', 'side'] as const).map(a.versusExp);
    for (const g of [a, b]) {
      g.endBattle(1);
    }
    run(40);
    fight({ exp: true });
    expect((['foe', 'side'] as const).map(a.versusExp)).toEqual([0xe320_f000, before[1]]);
    // Hay que saltarse a los del otro bando: en el puesto 1, `blo` es `bhs`.
    expect((['foe', 'side'] as const).map(b.versusExp)).toEqual([0xe320_f000, before[1] - 0x1000_0000]);
  });

  test('en un empate también se reparte, y nadie paga', async () => {
    fight({ exp: true });
    fall();
    for (const g of [a, b]) g.endBattle(2);
    await settle();
    expect([outcomes(), money()]).toEqual([
      ['draw', 'draw'],
      [1000, 1000],
    ]);
    expect([levels(a), levels(b)]).toEqual([
      [11, 5],
      [8, 10],
    ]);
  });

  test('se reparte sobre el equipo de antes, a los dos, y el juego mira quién evoluciona', async () => {
    fight({ exp: true });
    fall();
    a.endBattle(1);
    b.endBattle(0);
    await settle();
    expect([outcomes(), money()]).toEqual([
      ['won', 'lost'],
      [1300, 700],
    ]);
    expect([levels(a), levels(b)]).toEqual([
      [11, 5],
      [8, 10],
    ]);
    // Contra un entrenador y con una huida: copia el equipo y evoluciona, sin dinero y sin mandar a nadie a curarse.
    for (const g of [a, b]) expect([g.closed.at(-1), g.stranded, g.wentHome]).toEqual([[1, 3, 0], 0, 0]);
  });

  test('si nadie ha ganado nada, los equipos se quedan como estaban', async () => {
    const before = [a.team(), b.team()];
    fight({ exp: true });
    a.endBattle(1);
    b.endBattle(0);
    await settle();
    expect([outcomes(), a.team(), b.team()]).toEqual([['won', 'lost'], ...before]);
  });

  test.each([
    ['se rinde el lado 1', 1],
    ['se rinde el lado 0', 0],
  ] as const)('si %s, los dos conservan una vez lo ganado', async (_, gone) => {
    fight({ exp: true });
    fall();
    const [first, other] = gone ? [b, a] : [a, b];
    player(first).surrender();
    player(other).opponentLeft();
    player(other).opponentLeft();
    flying = [];
    await settle();
    expect(outcomes()).toEqual(gone ? ['won', 'lost'] : ['lost', 'won']);
    expect(money()).toEqual(gone ? [1300, 700] : [700, 1300]);
    expect([levels(a), levels(b)]).toEqual([
      [11, 5],
      [8, 10],
    ]);
    for (const g of [a, b]) expect([g.duel.phase(), g.box('phase'), free(g), g.stranded]).toEqual(['idle', PHASE.idle, true, 0]);
  });

  test('si mientras se reparte se carga otra partida, la apuesta ya decidida se paga una vez', async () => {
    fight({ exp: true });
    fall();
    player(a).opponentLeft();
    flying = [];
    expect(player(a).outcome()).toBeNull();
    run(6);
    a.setBox('phase', PHASE.idle);
    await settle();
    expect([player(a).outcome(), a.money()]).toEqual(['won', 1300]);
  });
});

describe('si alguien se va', () => {
  test('sin experiencia, se vuelve a antes del combate y se paga', () => {
    const before = [a.team(), b.team()];
    fight();
    player(b).surrender();
    player(a).opponentLeft();
    expect([outcomes(), money()]).toEqual([
      ['won', 'lost'],
      [1300, 700],
    ]);
    expect([a.team(), b.team()]).toEqual(before);
    flying = [];
    run(3);
    expect([free(a), free(b)]).toEqual([true, true]);
  });

  test('con el combate ya decidido, cuenta lo que ha pasado', () => {
    fight();
    a.endBattle(0);
    run(4);
    player(a).opponentLeft();
    b.endBattle(1);
    run(3);
    player(b).opponentLeft();
    run(40);
    expect([outcomes(), money()]).toEqual([
      ['lost', 'won'],
      [700, 1300],
    ]);
  });

  test('si el juego del lado 1 ya no puede acabar el suyo, vuelve al mapa con el resultado que le han dicho', () => {
    fight();
    a.endBattle(1);
    run(5);
    player(b).opponentLeft();
    expect(player(b).outcome()).toBeNull();
    b.now += 60_000;
    run(2);
    expect([player(b).outcome(), b.money(), free(b)]).toEqual(['lost', 700, true]);
  });

  test('si la vuelta falla, se repite en el siguiente fotograma sin cambiar el resultado', () => {
    const { checkpoint } = a.memory;
    let tries = 0;
    a.memory.checkpoint = () => {
      const real = checkpoint()!;
      return { ...real, back: () => ++tries > 1 && real.back() };
    };
    fight();
    player(a).surrender();
    expect(player(a).outcome()).toBeNull();
    player(a).opponentLeft();
    a.versus();
    expect([tries, player(a).outcome(), a.money()]).toEqual([2, 'lost', 700]);
  });

  test('si el juego se reinicia, no se queda esperando', () => {
    fight();
    a.title();
    for (let i = 0; i < 400 && !player(a).outcome(); i++) a.versus();
    expect([player(a).outcome(), a.duel.phase()]).toEqual(['draw', 'idle']);
  });
});
