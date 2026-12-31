import { type BattleOptions, type DuoPacket, encodePartyPk4, toWire, type WirePokemon } from '@ss-link/family-pokemon';
import { partyMon } from '@ss-link/family-pokemon/testing';
import { beforeEach, describe, expect, test } from 'vitest';
import { DuoGame, mon } from '../test/duo-game';
import { DUO_CODE as C } from '../test/fake-duo';
import { PHASE } from './program';
import { prizePacket } from './wire';

let a: DuoGame;
let b: DuoGame;
let flying: DuoPacket[];
const PLAIN: BattleOptions = { wager: 300, exp: false, double: false };
const player = (game: DuoGame) => game.duel.player;

/** Los dos avanzan a la vez; lo que manda cada uno llega a los dos en el siguiente fotograma. */
const run = (frames: number) => {
  for (let i = 0; i < frames; i++) {
    const now = flying;
    flying = [...a.play(now), ...b.play(now)];
  }
};
const ready = async (game: DuoGame) => {
  player(game).status();
  for (let i = 0; i < 8; i++) await Promise.resolve();
  game.play();
  game.play();
};
/** Los dos aceptan y empiezan el combate. */
const fight = (options: Partial<BattleOptions> = {}) => {
  const teams = [a, b].map((g) => player(g).reserve()!);
  run(20);
  [a, b].forEach((g, i) => {
    expect(player(g).prepare(i as 0 | 1, { ...PLAIN, ...options }, teams[1 - i])).toBe(true);
    player(g).start();
  });
  run(40);
  return teams;
};
const levels = (game: DuoGame) => game.saved().map((m) => m.level);
const outcomes = () => [a, b].map((g) => player(g).outcome());
const money = () => [a.money(), b.money()];

beforeEach(async () => {
  flying = [];
  a = new DuoGame([mon(1, 10), mon(2, 5)], { share: 0x8000, cap: 14 });
  b = new DuoGame([mon(3, 8), mon(4, 9)], { share: 0, cap: 20 });
  for (const g of [a, b]) g.money(1000);
  await ready(a);
  await ready(b);
});

describe('antes de empezar', () => {
  test('dice con quién puede combatir, cuánto dinero tiene y cuántos pueden luchar', () => {
    expect(player(a).status()).toEqual({ rules: 'bw', format: 'pk5', money: 1000, fighters: 2, busy: null });
    // Lo que admite el canal de los retos.
    a.money(2_000_000);
    expect(player(a).status().money).toBe(999_999);
  });

  test('hasta que nadie pregunta no se pone nada en el juego; y sin el código, o con el mapa ocupado, no se puede', async () => {
    const other = new DuoGame([mon(5, 5)]);
    for (let i = 0; i < 8; i++) await Promise.resolve();
    other.play();
    expect(other.fake.u32(other.base)).toBe(0);
    expect(player(other).status().busy).toBe('No se puede combatir ahora');
    a.busy = true;
    expect([player(a).status().busy, player(a).reserve()]).toEqual(['No se puede combatir ahora', null]);
  });

  test('la reserva deja quieto el mapa y da el equipo entero; cancelarla lo devuelve todo', () => {
    const team = player(a).reserve()!;
    expect(team.map((m) => m.format)).toEqual(['pk5', 'pk5']);
    expect(player(a).reserve()).toBeNull();
    run(20);
    expect([a.busy, a.box('phase'), a.box('versus'), a.duel.phase(), player(a).status().busy]).toEqual([
      true,
      PHASE.held,
      1,
      'joining',
      'No se puede combatir ahora',
    ]);
    // Vuelve al mapa también al perder, y el evento libera la preparación.
    expect([a.eventData(0x14), a.eventData(0x18), a.eventData(0x20)]).toEqual([0, 1, 0]);
    run(300);
    expect(a.box('patience')).toBeGreaterThan(0);
    player(a).cancel();
    expect([a.busy, a.box('phase'), a.duel.phase(), player(a).status().busy, a.money(), player(a).outcome()]).toEqual([
      false,
      PHASE.idle,
      'idle',
      null,
      1000,
      null,
    ]);
    expect(player(a).reserve()).toEqual(team);
  });

  test('sin punto de retorno no se reserva', () => {
    a.fake.memory.checkpoint = () => null;
    expect([player(a).reserve(), a.duel.phase()]).toEqual([null, 'idle']);
  });

  test('no se prepara con una apuesta o un equipo que no valen', () => {
    const theirs = player(b).reserve()!;
    const prepare = (options: Partial<BattleOptions>, team: readonly WirePokemon[] = theirs) => player(a).prepare(0, { ...PLAIN, ...options }, team);
    expect(prepare({})).toBe(false); // sin reservar
    player(a).reserve();
    for (const wager of [-1, 0.5, 1001, NaN]) expect(prepare({ wager }), `${wager}`).toBe(false);
    const other = toWire(encodePartyPk4(partyMon({ pid: 9, species: 25, nickname: 'P', level: 5, hp: 20, maxHp: 20 })));
    for (const team of [[], [...theirs, other], [{ ...theirs[0], data: 'mal' }]]) expect(prepare({}, team)).toBe(false);
    expect(prepare({ double: true }, theirs.slice(0, 1))).toBe(false);
    expect(prepare({ double: true })).toBe(true);
    expect(prepare({})).toBe(false); // ya está
  });
});

describe('el combate', () => {
  test('cada juego lo llena desde su puesto, con la conexión de la app, y no pasa por la pareja', () => {
    fight({ double: true });
    [a, b].forEach((g, side) => {
      const fills = g.calls.filter((c) => c.func === C.fillVersus).map((c) => c.args);
      expect(fills.at(-1)!.slice(2)).toEqual([1, 0, g.base + 0x80, 1, side, 4]);
      expect([g.box('phase'), g.setup(0), g.setup(4), g.setup(0x18)]).toEqual([PHASE.fight, 3, 1, 0x047d046b]);
      expect([g.box('share0'), g.box('cap0'), g.box('share2'), g.box('cap2')]).toEqual([0x8000, 14, 0, 20]);
      expect([g.pairs.includes(true), g.duel.outcome(), g.duel.challenge()]).toEqual([false, null, null]);
    });
    a.duel.partnerGone();
    a.duel.cancel();
    expect(a.box('phase')).toBe(PHASE.fight);
  });

  test('un solo Pokémon por lado: la regla es la individual', () => {
    fight();
    expect(a.setup(4)).toBe(0);
  });

  test('lo que llega se entrega sin tocar los puestos', () => {
    fight();
    a.loadBattle();
    a.play([{ from: 1, type: 0, data: new Uint8Array(4) }]);
    expect(a.fake.u32(a.base + 0x800 + 4 + 0x2000 + 4)).toBeGreaterThan(0);
    expect(a.seats()).toEqual([0, 1, 2, 3, 4, 2]);
  });

  test.each([
    [1, 0, ['won', 'lost'], [1300, 700]],
    [0, 1, ['lost', 'won'], [700, 1300]],
    [2, 2, ['draw', 'draw'], [1000, 1000]],
  ] as const)('con resultado %i, la apuesta cambia de manos una vez y los equipos vuelven como estaban', (mine, theirs, results, after) => {
    const before = [a.saved(), b.saved()];
    fight();
    a.finish(mine);
    b.finish(theirs);
    run(20);
    expect([outcomes(), money()]).toEqual([results, after]);
    expect([a.saved(), b.saved()]).toEqual(before);
    for (const g of [a, b]) {
      expect([g.busy, g.duel.phase(), g.box('phase'), g.box('versus')]).toEqual([false, 'idle', PHASE.idle, 0]);
      player(g).opponentLeft();
      player(g).surrender();
    }
    run(5);
    expect(money()).toEqual(after);
    // Y se puede volver a retar.
    expect(player(a).reserve()).toHaveLength(2);
    expect(player(a).outcome()).toBeNull();
  });

  test('el resultado que vale es el del lado 0', () => {
    fight();
    a.finish(1);
    b.finish(1);
    run(20);
    expect([outcomes(), money()]).toEqual([
      ['won', 'lost'],
      [1300, 700],
    ]);
  });

  test('el dinero no pasa del tope del juego', () => {
    b.money(9_999_900);
    fight();
    a.finish(0);
    b.finish(1);
    run(20);
    expect(money()).toEqual([700, 9_999_999]);
  });

  test('lo que no es de un reto acaba en empate, donde estaban', () => {
    fight();
    a.play([prizePacket(100)]);
    expect([player(a).outcome(), a.busy, a.money()]).toEqual(['draw', false, 1000]);
  });

  test('un estado sin el código acaba en empate', () => {
    fight();
    a.fake.put(a.base, new Uint8Array(0x4e00));
    a.busy = false;
    a.play();
    expect([player(a).outcome(), a.money(), a.duel.phase()]).toEqual(['draw', 1000, 'idle']);
  });
});

describe('con experiencia', () => {
  /** Sube al 11: 11³. */
  const UP = 11 ** 3 - 10 ** 3;

  test('se reparte sobre el equipo de antes, a los dos, y solo evoluciona quien gana', () => {
    fight({ exp: true });
    expect([a.pairs.at(-1), b.pairs.at(-1)]).toEqual([true, true]);
    // El juego ha dejado a los suyos sin PS en la copia del combate.
    for (const g of [a, b])
      g.party(
        g.setup(0x24),
        g.saved().map((m) => ({ ...m, hp: 0 })),
      );
    a.finish(1, [
      [0, 0, UP, [3]],
      [1, 1, 10 ** 3 - 9 ** 3],
    ]);
    b.finish(0);
    const seen: number[][] = [];
    for (let i = 0; i < 60 && seen.length < 2; i++) {
      run(1);
      for (const g of [a, b]) if (g.box('settled') && g.box('phase') === PHASE.fight) seen.push([g === a ? 0 : 1, g.setup(0), g.setup(0x8c), g.setup(0x88)]);
    }
    expect(seen.sort()).toEqual([
      [0, 1, 3, 0],
      [1, 1, 0, 0],
    ]);
    run(20);
    expect([outcomes(), money()]).toEqual([
      ['won', 'lost'],
      [1300, 700],
    ]);
    expect([levels(a), levels(b)]).toEqual([
      [11, 5],
      [8, 10],
    ]);
    expect([a.saved()[0].hp, b.saved()[0].hp, a.saved()[0].evs.hp]).toEqual([20, 20, 3]);
    expect([a.pairs.at(-1), b.pairs.at(-1)]).toEqual([false, false]);
  });

  test('si nadie ha ganado nada, los equipos se quedan como estaban', () => {
    const before = [a.saved(), b.saved()];
    fight({ exp: true });
    a.finish(1);
    b.finish(0);
    run(40);
    expect([outcomes(), money()]).toEqual([
      ['won', 'lost'],
      [1300, 700],
    ]);
    expect([a.saved(), b.saved()]).toEqual(before);
  });

  test.each([
    ['se rinde el lado 1', 1],
    ['se rinde el lado 0', 0],
  ] as const)('si %s, los dos conservan una vez lo ganado', (_, gone) => {
    fight({ exp: true });
    // Va por la mitad: hay lo apuntado, pero no ha acabado.
    a.finish(0, [
      [0, 0, UP],
      [1, 1, 10 ** 3 - 9 ** 3],
    ]);
    a.set('settling', 0);
    run(3);
    const [first, other] = gone ? [b, a] : [a, b];
    player(first).surrender();
    player(other).opponentLeft();
    player(other).opponentLeft();
    flying = [];
    run(60);
    expect(outcomes()).toEqual(gone ? ['won', 'lost'] : ['lost', 'won']);
    expect(money()).toEqual(gone ? [1300, 700] : [700, 1300]);
    expect([levels(a), levels(b)]).toEqual([
      [11, 5],
      [8, 10],
    ]);
    expect([a.busy, b.busy, a.duel.phase(), b.duel.phase()]).toEqual([false, false, 'idle', 'idle']);
  });

  test('al recuperarlo, si el jugador cambia el orden de su equipo a la vez, cada uno recibe lo suyo', () => {
    fight({ exp: true });
    a.finish(0, [[0, 0, UP]]);
    a.set('settling', 0);
    run(3);
    player(a).opponentLeft();
    a.play();
    a.party(a.savedAt, [mon(2, 5), mon(1, 10)]);
    flying = [];
    run(60);
    expect(a.saved().map((m) => [m.pid, m.level])).toEqual([
      [2, 5],
      [1, 11],
    ]);
  });

  test('si el código desaparece mientras se reparte, la apuesta ya decidida se paga una vez', () => {
    fight({ exp: true });
    a.finish(0, [[0, 0, UP]]);
    a.set('settling', 0);
    run(3);
    player(a).opponentLeft();
    expect(player(a).outcome()).toBeNull();
    a.fake.put(a.base, new Uint8Array(0x4e00));
    a.busy = false;
    a.play();
    a.play();
    expect([player(a).outcome(), a.money(), a.duel.phase()]).toEqual(['won', 1300, 'idle']);
  });
});

describe('si alguien se va', () => {
  test('sin experiencia, se vuelve a antes del combate y se paga', () => {
    const before = [a.saved(), b.saved()];
    fight();
    player(b).surrender();
    player(a).opponentLeft();
    expect([outcomes(), money()]).toEqual([
      ['won', 'lost'],
      [1300, 700],
    ]);
    expect([a.saved(), b.saved(), a.busy, b.busy]).toEqual([...before, false, false]);
  });

  test('con el combate ya decidido, cuenta lo que ha pasado', () => {
    fight();
    a.finish(0);
    run(2);
    player(a).opponentLeft();
    b.finish(1);
    run(1);
    player(b).opponentLeft();
    run(20);
    expect([outcomes(), money()]).toEqual([
      ['lost', 'won'],
      [700, 1300],
    ]);
  });

  test('si el juego del lado 1 ya no puede acabar el suyo, vuelve al mapa con el resultado que le han dicho', () => {
    fight();
    a.finish(1);
    run(3);
    player(b).opponentLeft();
    expect(player(b).outcome()).toBeNull();
    b.now += 60_000;
    run(1);
    expect([player(b).outcome(), b.money(), b.busy]).toEqual(['lost', 700, false]);
  });

  test('si la vuelta falla, se repite en el siguiente fotograma sin cambiar el resultado', () => {
    const { checkpoint } = a.fake.memory;
    let tries = 0;
    a.fake.memory.checkpoint = () => {
      const real = checkpoint()!;
      return { ...real, back: () => ++tries > 1 && real.back() };
    };
    fight();
    player(a).surrender();
    expect(player(a).outcome()).toBeNull();
    player(a).opponentLeft();
    a.play();
    expect([tries, player(a).outcome(), a.money()]).toEqual([2, 'lost', 700]);
  });
});
